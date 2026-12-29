import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { requestSchema, splitProse, toEntries } from "../../src/input.ts";
import { datesIn, morningOf } from "../../src/time.ts";

const file = JSON.parse(readFileSync("public/data/events.json", "utf8"));
const prose = readFileSync("public/data/night-logs.md", "utf8");

test("the shift ends at 07:00 hotel time, inclusive, whatever offset the timestamp uses", () => {
  expect(morningOf("2026-05-30T07:00:00+08:00", "+08:00")).toBe("2026-05-30");
  expect(morningOf("2026-05-30T07:00:01+08:00", "+08:00")).toBe("2026-05-31");
  expect(morningOf("2026-05-29T23:00:00Z", "+08:00")).toBe("2026-05-30");
  expect(morningOf("2026-05-29T22:40:00+08:00", "+08:00")).toBe("2026-05-30");
});

test("an event filed in the wrong place is dated by its timestamp", () => {
  const { entries } = toEntries({ hotel: file.hotel, events: file.events, proseText: prose, morningDate: "2026-05-29" });
  expect(entries.find((e) => e.id === "evt_0014")!.morning).toBe("2026-05-30");
});

test("prose excerpts are verbatim, dated by their heading, and skip the file introduction", () => {
  const { entries } = splitProse(prose, "2026-05-30");
  expect(entries.every((e) => prose.includes(e.text) && e.morning === "2026-05-28")).toBe(true);
  expect(entries.filter((e) => /房|no-show/.test(e.text))).toHaveLength(2);
  expect(entries.some((e) => e.text.startsWith(">") || e.text.startsWith("#"))).toBe(false);
});

test("several nights, single dates and undated headings", () => {
  const { entries, undatedHeadings } = splitProse("## Night of 3 June\n\nTap drips.\n\n## Morning 6 June\n1. Lift stuck\n2. Lift fixed\n\n## Relief notes\n\nBulb out.", "2026-06-06");
  expect(entries.map((e) => [e.text, e.morning])).toEqual([["Tap drips.", "2026-06-04"], ["Lift stuck", "2026-06-06"], ["Lift fixed", "2026-06-06"], ["Bulb out.", null]]);
  expect(undatedHeadings).toEqual(["## Relief notes"]);
});

test("dates without a year take the nearest year", () => {
  expect(datesIn("Night of 31 Dec → morning 1 Jan", "2027-01-01")).toEqual(["2026-12-31", "2027-01-01"]);
  expect(datesIn("Wed 27 May to May 28th", "2026-05-30")).toEqual(["2026-05-27", "2026-05-28"]);
});

test("rejects bad dates, timestamps and types", () => {
  const ok = { hotel: { id: "h", name: "H", timezone: "+08:00" }, events: [], proseText: "", morningDate: "2026-05-30" };
  const event = { id: "e", timestamp: "2026-05-30T01:00:00+08:00", type: "note", description: "x", status: "resolved" };
  expect(requestSchema.safeParse(ok).success).toBe(true);
  const bad = [
    { ...ok, morningDate: "2026-02-30" },
    { ...ok, morningDate: "30/05/2026" },
    { ...ok, events: {} },
    { ...ok, proseText: null },
    { ...ok, hotel: { ...ok.hotel, timezone: "Singapore" } },
    { ...ok, events: [{ ...event, timestamp: "2026-05-32T01:00:00+08:00" }] },
    { ...ok, events: [{ ...event, timestamp: "yesterday" }] },
    { ...ok, events: [{ ...event, room: 204 }] },
  ];
  for (const b of bad) expect(requestSchema.safeParse(b).success, JSON.stringify(b)).toBe(false);
});
