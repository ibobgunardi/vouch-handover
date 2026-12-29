import { createHash, randomUUID } from "node:crypto";
import { Hono } from "hono";
import { getCache } from "@vercel/functions";
import { bodyLimit } from "hono/body-limit";
import { buildHandover, type Handover } from "./handover.ts";
import { requestSchema } from "./input.ts";
import { makeLog } from "./log.ts";
import { type Complete, GenerationError, callProvider, models, REVIEWER } from "./model.ts";

import { addSecondCheck } from "./review.ts";

const KEEP_S = 14 * 24 * 3600;
const KEEP_BACKUP_S = 600; // a weaker answer should not outlive the busy spell that caused it

type Store = { get(key: string): Promise<unknown>; set(key: string, value: Handover, seconds: number): Promise<unknown> };

// Same input, same answer, and no second model call. On Vercel the store is shared by all instances of one deployment.
function makeStore(): Store {
  if (process.env.VERCEL) {
    const shared = getCache({ namespace: `handover-${process.env.VERCEL_DEPLOYMENT_ID ?? ""}` });
    return { get: (k) => shared.get(k), set: (k, v, seconds) => shared.set(k, v, { ttl: seconds }) };
  }
  const local = new Map<string, Handover>();
  return { get: async (k) => local.get(k), set: async (k, v) => local.set(k, v) };
}

export function createApp(complete: Complete = callProvider) {
  const app = new Hono();
  const store = makeStore();

  app.get("/", (c) => c.redirect("/index.html"));

  app.post("/handover", bodyLimit({ maxSize: 1_000_000, onError: (c) => c.json({ error: "Request body is larger than 1 MB." }, 413) }), async (c) => {
    const requestId = randomUUID();
    c.header("X-Request-Id", requestId);
    let body: unknown;
    try {
      body = JSON.parse(await c.req.text());
    } catch {
      makeLog({ requestId })("request.rejected", { reason: "malformed JSON" });
      return c.json({ error: "Body is not valid JSON.", requestId }, 400);
    }
    const parsed = requestSchema.safeParse(body);
    if (!parsed.success) {
      const details = parsed.error.issues.slice(0, 20).map((i) => ({ field: i.path.join("."), message: i.message }));
      makeLog({ requestId })("request.rejected", { reason: "invalid fields", fields: details.map((d) => d.field) });
      return c.json({ error: "Invalid request.", details, requestId }, 422);
    }
    const req = parsed.data;
    const log = makeLog({ requestId, hotel: req.hotel.id, morning: req.morningDate });
    const hash = createHash("sha256").update(JSON.stringify(req)).digest("hex");
    const saved = (await store.get(hash).catch(() => null)) as Handover | null | undefined; // a broken cache must not stop a handover
    if (saved) {
      log("cache.hit", { input: hash.slice(0, 12) });
      return c.json(saved);
    }
    try {
      log("request.accepted", { input: hash.slice(0, 12) });
      const handover = await buildHandover(req, log, complete, models());
      await addSecondCheck(handover, log, complete, process.env.REVIEWER || REVIEWER);
      const best = handover.writtenBy === models()[0];
      if (!best) {
        // Another request may have saved a first-choice answer meanwhile; a backup answer must not replace it.
        const better = (await store.get(hash).catch(() => null)) as Handover | null | undefined;
        if (better?.writtenBy === models()[0]) {
          log("cache.kept_better", { model: handover.writtenBy });
          return c.json(better);
        }
      }
      await store.set(hash, handover, best ? KEEP_S : KEEP_BACKUP_S).catch(() => log("cache.failed"));
      return c.json(handover);
    } catch (e) {
      const known = e instanceof GenerationError;
      log("handover.failed", { error: known ? e.message : (e as Error).stack });
      return c.json({ error: "The handover could not be generated. This is not an all-clear; please retry or read the log directly.", requestId }, known ? 502 : 500);
    }
  });

  return app;
}

export default createApp();
