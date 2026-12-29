// Expected handovers, written from the raw data before any prompt existed (docs/PRD.md, section 4).
// Matching is by source: `refs` are the event IDs an item must cite, `prose` is a verbatim fragment of a cited excerpt.
export type Expected = { name: string; refs?: string[]; prose?: string; priority: string[]; state: string };

const PASSPORTS = ["evt_0003", "evt_0009"];

export const answerKey: Record<string, Expected[]> = {
  "2026-05-29": [
    { name: "208 safe", prose: "208 房", priority: ["act"], state: "still_open" },
    { name: "passports", refs: PASSPORTS, priority: ["act"], state: "still_open" },
    { name: "220 refund", refs: ["evt_0017"], priority: ["act"], state: "new_tonight" },
    { name: "309 deposit", refs: ["evt_0007"], prose: "309 —", priority: ["act"], state: "still_open" },
    { name: "312 dispute", refs: ["evt_0010", "evt_0012"], prose: "312 那个", priority: ["pending"], state: "still_open" },
    { name: "205 occupancy", refs: ["evt_0024"], prose: "205 had the door ajar", priority: ["pending"], state: "still_open" },
    { name: "112 aircon", refs: ["evt_0002"], prose: "Room 112 aircon", priority: ["pending"], state: "still_open" },
    { name: "309 identity", refs: ["evt_0006"], priority: ["pending"], state: "still_open" },
    { name: "breakfast", refs: ["evt_0015"], priority: ["pending"], state: "new_tonight" },
    { name: "301 unwell", refs: ["evt_0016"], priority: ["pending"], state: "new_tonight" },
    { name: "wifi", prose: "wifi kept dropping", priority: ["fyi"], state: "still_open" },
    { name: "coffee machine", prose: "Coffee machine", priority: ["fyi"], state: "still_open" },
    { name: "leak", refs: ["evt_0008", "evt_0013"], prose: "The leak in the 2nd floor", priority: ["fyi"], state: "newly_resolved" },
  ],
  "2026-05-30": [
    { name: "309 deposit", refs: ["evt_0007", "evt_0014"], prose: "309 —", priority: ["act"], state: "still_open" },
    { name: "passports", refs: [...PASSPORTS, "evt_0019"], priority: ["act"], state: "still_open" },
    { name: "208 safe", prose: "208 房", priority: ["act"], state: "still_open" },
    { name: "205 occupancy", refs: ["evt_0024"], prose: "205 had the door ajar", priority: ["act"], state: "still_open" },
    { name: "112 aircon", refs: ["evt_0002", "evt_0018"], prose: "Room 112 aircon", priority: ["act"], state: "still_open" },
    { name: "226 damage", refs: ["evt_0023"], priority: ["pending"], state: "new_tonight" },
    { name: "214 note", refs: ["evt_0026"], priority: ["pending"], state: "new_tonight" },
    { name: "117 parcel", refs: ["evt_0022"], priority: ["pending"], state: "new_tonight" },
    { name: "312 dispute", refs: ["evt_0010", "evt_0012"], prose: "312 那个", priority: ["pending"], state: "still_open" },
    { name: "220 refund", refs: ["evt_0017"], priority: ["pending"], state: "still_open" },
    { name: "309 identity", refs: ["evt_0006"], priority: ["pending"], state: "still_open" },
    { name: "breakfast", refs: ["evt_0015"], priority: ["pending"], state: "still_open" },
    { name: "301 unwell", refs: ["evt_0016"], priority: ["pending"], state: "still_open" },
    { name: "230 no deposit due", refs: ["evt_0025"], priority: ["fyi"], state: "new_tonight" },
    { name: "wifi", prose: "wifi kept dropping", priority: ["fyi"], state: "still_open" },
    { name: "coffee machine", prose: "Coffee machine", priority: ["fyi"], state: "still_open" },
    { name: "leak", refs: ["evt_0008", "evt_0013"], prose: "The leak in the 2nd floor", priority: ["fyi"], state: "resolved_earlier" },
  ],
};
