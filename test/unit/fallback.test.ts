import { afterEach, expect, test, vi } from "vitest";
import { createApp } from "../../src/app.ts";

vi.spyOn(console, "log").mockImplementation(() => {});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

const body = JSON.stringify({ hotel: { id: "h", name: "H", timezone: "+08:00" }, events: [{ id: "a", timestamp: "2026-06-03T01:00:00+08:00", type: "note", description: "Tap drips.", status: "unresolved" }], proseText: "", morningDate: "2026-06-03" });
const content = JSON.stringify({ issues: [{ entries: [{ id: "a", effect: "opened" }], summary: "Tap drips.", action: "Check the tap.", signals: [], dates: [], gaps: [] }], noIssue: [] });

// `openrouter` and `nvidia` answer with a status; 200 carries a valid reading.
function providers(openrouter: number, nvidia: number) {
  vi.stubEnv("OPENROUTER_API_KEY", "or-test");
  vi.stubEnv("NVIDIA_API_KEY", "nv-test");
  vi.stubEnv("BUSY_RETRY_MS", "0");
  vi.stubEnv("MODELS", "first:free,nvidia:maker/second");
  const calls: { host: string; model: string; auth: string }[] = [];
  vi.stubGlobal("fetch", async (url: string, init: { body: string; headers: Record<string, string> }) => {
    const host = new URL(url).host;
    calls.push({ host, model: JSON.parse(init.body).model, auth: init.headers.Authorization! });
    const status = host.includes("nvidia") ? nvidia : openrouter;
    return Response.json({ choices: [{ message: { content }, finish_reason: "stop" }] }, { status });
  });
  return calls;
}
const post = () => createApp().request("/handover", { method: "POST", body });

test("a busy first provider falls back to NVIDIA, each with its own key", async () => {
  const calls = providers(429, 200);
  expect((await post()).status).toBe(200);
  const first = { host: "openrouter.ai", model: "first:free", auth: "Bearer or-test" };
  expect(calls.slice(0, 5)).toEqual([
    ...Array(4).fill(first), // asked again while busy
    { host: "integrate.api.nvidia.com", model: "maker/second", auth: "Bearer nv-test" },
  ]);
});

test("the backup is not called when the first provider answers", async () => {
  const calls = providers(200, 200);
  expect((await post()).status).toBe(200);
  expect(calls.every((c) => c.host === "openrouter.ai")).toBe(true);
});

test("both providers busy is an error, not an empty handover", async () => {
  providers(429, 503);
  const res = await post();
  expect(res.status).toBe(502);
  expect(await res.json()).not.toHaveProperty("items");
});

test("a backup answer never replaces a first-choice answer saved meanwhile", async () => {
  vi.stubEnv("OPENROUTER_API_KEY", "or-test");
  vi.stubEnv("NVIDIA_API_KEY", "nv-test");
  vi.stubEnv("BUSY_RETRY_MS", "0");
  vi.stubEnv("MODELS", "first:free,nvidia:maker/second");
  let busy = true;
  let release = () => {};
  const held = new Promise<void>((r) => (release = r));
  vi.stubGlobal("fetch", async (url: string) => {
    const ok = Response.json({ choices: [{ message: { content }, finish_reason: "stop" }] });
    if (url.includes("nvidia")) return held.then(() => ok);
    return busy ? Response.json({}, { status: 429 }) : ok;
  });
  const app = createApp();
  const send = () => app.request("/handover", { method: "POST", body });
  const slow = send(); // busy, so it waits on the backup
  await new Promise((r) => setTimeout(r, 50));
  busy = false;
  expect(await (await send()).json()).toMatchObject({ writtenBy: "first:free" });
  release();
  expect(await (await slow).json()).toMatchObject({ writtenBy: "first:free" });
  expect(await (await send()).json()).toMatchObject({ writtenBy: "first:free" });
});
