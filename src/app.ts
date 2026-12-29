import { createHash, randomUUID } from "node:crypto";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { buildHandover, type Handover } from "./handover.ts";
import { requestSchema } from "./input.ts";
import { makeLog } from "./log.ts";
import { type Complete, GenerationError, models, openRouter } from "./model.ts";

const KEEP = 50;

export function createApp(complete: Complete = openRouter) {
  const app = new Hono();
  // Same input, same answer, and no second model call. Per instance only.
  const cache = new Map<string, Handover>();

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
    const known = cache.get(hash);
    if (known) {
      log("cache.hit", { input: hash.slice(0, 12) });
      return c.json(known);
    }
    try {
      log("request.accepted", { input: hash.slice(0, 12) });
      const handover = await buildHandover(req, log, complete, models());
      if (cache.size >= KEEP) cache.delete(cache.keys().next().value!);
      cache.set(hash, handover);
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
