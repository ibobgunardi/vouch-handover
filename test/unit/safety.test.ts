import { expect, test } from "vitest";
import { buildHandover } from "../../src/handover.ts";
import type { HandoverRequest } from "../../src/input.ts";
import type { Reading } from "../../src/model.ts";
import { personAtRisk } from "../../src/safety.ts";

const ev = (id: string, description: string, status = "pending", more = {}) => ({ id, timestamp: "2026-06-03T03:00:00+08:00", type: "incident", room: "501", guest: "Ann Lim", description, status, ...more });
const run = (req: Partial<HandoverRequest>, reading: Partial<Reading>) =>
  buildHandover({ hotel: { id: "h", name: "H", timezone: "+08:00" }, events: [], proseText: "", morningDate: "2026-06-03", ...req }, () => {}, async () => JSON.stringify({ issues: [], noIssue: [], ...reading }), ["fake"]);
const issue = (id: string, effect: "opened" | "info" | "resolved", summary: string) => ({ entries: [{ id, effect }], summary, action: "", signals: [], dates: [], gaps: [] });
const night = (text: string) => `## Night of 2 June → morning 3 June\n\n- ${text}\n`;

test.each([
  "Guest had chest pain, rested in the lobby.", "Guest reported chest tightness.", "Guest says he can't breathe properly.", "Guest fainted by the pool.", "Child fell down the stairs.",
  "Guest slipped in the shower.", "Staff member injured his hand.", "Small fire in the pantry, put out.", "Smell of gas on floor 4.", "Guest felt unwell, declined ambulance.",
  "Tamu mengeluh nyeri dada.", "客人说胸口痛。", "お客様が胸が痛いと言っています。",
])("a person at risk is recognised without the model: %s", (text) => expect(personAtRisk({ text })).toBe(true));

test.each(["Smoke alarm battery chirping, swapped it.", "Fire door jammed.", "Guest fell asleep in the lobby.", "Leak by the lift.", "Shower has no hot water.", "The booking fell through.", "Shelf collapsed.", "Guest lost his passport."])("ordinary matters are not: %s", (text) => expect(personAtRisk({ text })).toBe(false));

test("chest pain comes first, above every other urgent item, even when the model gives no signal", async () => {
  const events = [ev("a", "Form not sent.", "unresolved", { type: "compliance", room: "101" }), ev("b", "Guest had chest pain, said he was okay.")];
  const h = await run({ events }, { issues: [issue("a", "opened", "Form not sent."), issue("b", "opened", "Guest had chest pain.")] });
  expect(h.items.map((i) => [i.refs[0], i.priority, i.why])).toEqual([["b", "act", "person_at_risk"], ["a", "act", "legal_reporting"]]);
});

test("a closed medical event still comes first on its own morning, and not after", async () => {
  const events = [ev("a", "Guest had chest pain, taken to hospital.", "resolved")];
  const reading = { issues: [issue("a", "info", "Guest had chest pain.")] };
  const h = await run({ events }, reading);
  expect(h.items[0]).toMatchObject({ priority: "act", why: "person_at_risk", state: "new_tonight" });
  expect(h.items[0]!.flags[0]).toContain("check how they are");
  const next = await run({ events, morningDate: "2026-06-04" }, reading);
  expect(next.items).toEqual([]);
  expect(next.notShown.map((n) => n.ref)).toEqual(["a"]);
});

test("a medical event the model sets aside is shown in its own words, first", async () => {
  const h = await run({ events: [ev("a", "Guest had chest pain.", "resolved")] }, { noIssue: ["a"] });
  expect(h.items[0]).toMatchObject({ priority: "act", why: "person_at_risk" });
});

test("a written complaint cannot be set aside or closed on an assumption", async () => {
  const proseText = night("Someone called around 4am about a noisy fan. They never rang back, so I assume it stopped.");
  const aside = await run({ proseText }, { noIssue: ["prose_1"] });
  expect(aside.items.map((i) => i.refs)).toEqual([["prose_1"]]);
  for (const effect of ["info", "resolved"] as const) {
    const h = await run({ proseText, morningDate: "2026-06-04" }, { issues: [issue("prose_1", effect, "Noisy fan.")] });
    expect(h.items[0]).toMatchObject({ state: "still_open", why: "assumed_resolved" });
  }
  expect((await run({ proseText: night("Thanks all, good night.") }, { noIssue: ["prose_1"] })).items).toEqual([]);
});

test("a finished check-in is attached to the open item that questions it, without changing its state", async () => {
  const events = [ev("in", "Checked in for 4 nights.", "resolved", { timestamp: "2026-06-01T22:00:00+08:00", type: "check_in" }), ev("other", "Checked in.", "resolved", { timestamp: "2026-06-01T22:00:00+08:00", type: "check_in", guest: "Raj Patel" })];
  const h = await run({ events, proseText: night("Room 501 looks empty, system still shows Ms Lim there.") }, { issues: [issue("in", "info", "Checked in."), issue("other", "info", "Checked in."), issue("prose_1", "opened", "Room 501 looks empty.")] });
  expect(h.items).toHaveLength(1);
  expect(h.items[0]).toMatchObject({ refs: ["in", "prose_1"], state: "new_tonight", priority: "pending" });
  expect(h.notShown.map((n) => n.ref)).toEqual(["other"]);
});
