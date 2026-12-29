import { expect, test, vi } from "vitest";
import { createApp } from "../../src/app.ts";

vi.spyOn(console, "log").mockImplementation(() => {});
const valid = {
  hotel: { id: "h", name: "H", timezone: "+08:00" },
  events: [{ id: "a", timestamp: "2026-06-03T01:00:00+08:00", type: "note", room: "501", guest: "Ana Secret", description: "<img src=x onerror=alert(1)> Tap drips.", status: "unresolved" }],
  proseText: "",
  morningDate: "2026-06-03",
};
const reading = JSON.stringify({ issues: [{ entries: [{ id: "a", effect: "opened" }], summary: "Tap drips.", action: "Check the tap.", signals: [], dates: [], gaps: [] }], noIssue: [] });
const post = (app: ReturnType<typeof createApp>, body: unknown) => app.request("/handover", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) });

test("bad input is a 4xx and never reaches the model", async () => {
  const model = vi.fn();
  const app = createApp(model);
  expect((await post(app, "{oops")).status).toBe(400);
  expect((await post(app, { ...valid, morningDate: "2026-13-01" })).status).toBe(422);
  expect((await post(app, { ...valid, events: "none" })).status).toBe(422);
  expect((await post(app, "null")).status).toBe(422);
  expect((await post(app, { ...valid, proseText: "x".repeat(1_100_000) })).status).toBe(413);
  expect(model).not.toHaveBeenCalled();
});

test("generation failure is a 502 without items, and a retry can succeed", async () => {
  const model = vi.fn().mockRejectedValue(new Error("down"));
  const app = createApp(model);
  const res = await post(app, valid);
  expect(res.status).toBe(502);
  expect(await res.json()).not.toHaveProperty("items");
  model.mockReset().mockResolvedValue(reading);
  expect((await post(app, valid)).status).toBe(200);
});

test("a repeated request returns the same handover without a second model call", async () => {
  const model = vi.fn().mockResolvedValue(reading);
  const app = createApp(model);
  const [a, b] = [await (await post(app, valid)).json(), await (await post(app, valid)).json()];
  expect(a).toEqual(b);
  expect(model).toHaveBeenCalledTimes(2); // writer and second reader, once each
  expect(a.sources.a.text).toBe(valid.events[0]!.description); // evidence is returned untouched
});

test("logs name the hotel, night and reason but no guest or log text", async () => {
  const log = vi.mocked(console.log).mockClear();
  await post(createApp(async () => reading), valid);
  const lines = log.mock.calls.map((c) => String(c[0]));
  expect(lines.some((l) => { const j = JSON.parse(l); return j.step === "item" && j.hotel === "h" && j.morning === "2026-06-03" && j.why === "open"; })).toBe(true);
  expect(lines.join()).not.toMatch(/Ana Secret|Tap drips/);
});

test("the second check only adds pointers, and its failure never blocks a handover", async () => {
  const answer = (findings: unknown) => createApp(async (m) => (m[0]!.content.includes("second reader") ? JSON.stringify({ findings }) : reading));
  const f = { item: 0, kind: "contradicts_source", entryId: "a", quote: "Tap drips.", reason: "x" };
  const flagged = await (await post(answer([f, { ...f, quote: "not in the log" }, { ...f, item: 7 }]), valid)).json();
  expect(flagged.items[0].flags.filter((x: string) => x.startsWith("Second check"))).toHaveLength(1);
  expect(flagged).toMatchObject({ secondCheck: "done", items: [{ text: "Check the tap. Tap drips.", priority: "pending" }] });
  const broken = await post(answer("nonsense"), valid);
  expect(broken.status).toBe(200);
  expect(await broken.json()).toMatchObject({ secondCheck: "not_done", items: [{ priority: "pending" }] });
});

test("the site root leads to the browser view", async () => {
  const res = await createApp().request("/");
  expect([res.status, res.headers.get("location")]).toEqual([302, "/index.html"]);
});
