import type { Entry, HandoverRequest } from "./input.ts";
import { toEntries } from "./input.ts";
import type { Log } from "./log.ts";
import { type Complete, type Issue, type Reading, read } from "./model.ts";
import { personAtRisk } from "./safety.ts";
import { addDays, datesIn, localDate, prettyDate } from "./time.ts";

export type Priority = "act" | "pending" | "fyi";
export type State = "still_open" | "newly_resolved" | "new_tonight" | "resolved_earlier";
export type Item = { text: string; action: string; summary: string; priority: Priority; state: State; refs: string[]; flags: string[]; why: string };
export type Handover = {
  morningDate: string;
  items: Item[];
  sources: Record<string, { text: string; [k: string]: unknown }>;
  warnings: string[];
  notShown: { ref: string; reason: string }[];
  secondCheck: "done" | "not_done";
  writtenBy: string | null; // the model that read the log
};

type Ctx = { byId: Map<string, Entry>; morning: string; tz: string };

const squash = (s: string) => s.normalize("NFKC").toLowerCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, " ").trim();
const facts = (e: Entry) => squash([e.text, e.room, e.guest, e.type?.replaceAll("_", " "), e.time].filter(Boolean).join(" ; "));
const openStatus = (e: Entry) => e.status === "unresolved" || e.status === "pending";

// ---- Checks on what the model wrote ----

const COMMON = new Set(
  "i sgd ota id wifi wi-fi pm am ac monday tuesday wednesday thursday friday saturday sunday january february march april may june july august september october november december".split(" "),
);

// Digits and proper names in generated wording must exist in the cited entries.
export function unsupported(text: string, cited: Entry[]): string[] {
  const source = cited.map(facts).join("\n");
  const numbers = new Set(source.match(/\d+(?:[.,]\d+)*/g) ?? []);
  for (const e of cited) if (e.morning) for (const d of [e.morning, addDays(e.morning, -1)]) numbers.add(String(Number(d.slice(8))));
  const bad = (text.normalize("NFKC").match(/\d+(?:[.,]\d+)*/g) ?? []).filter((n) => !numbers.has(n) && !numbers.has(n.replaceAll(",", "")));
  // A capital inside a sentence marks a name; the first word of a sentence is a capital only by grammar.
  for (const m of text.matchAll(/(?<=[^.!?:"“\s]\s+["'(“]?)\p{Lu}[\p{L}'’-]*/gu)) {
    const w = squash(m[0]).replace(/'s$/, "");
    if (!COMMON.has(w) && !source.includes(w)) bad.push(m[0]);
  }
  return [...new Set(bad)];
}

// Quotes must match word for word; punctuation and spacing may differ, because models tidy those up.
const wordsOnly = (s: string) => squash(s).replace(/[^\p{L}\p{N}]+/gu, "");
const quoted = (q: { entryId: string; quote: string }, issue: Issue, ctx: Ctx) => {
  const e = ctx.byId.get(q.entryId);
  const quote = wordsOnly(q.quote);
  return !!e && issue.entries.some((x) => x.id === q.entryId) && quote.length > 1 && wordsOnly(facts(e)).includes(quote);
};

// Words whose meaning depends on the day they are read. They are flagged, not sent back: a retry took 50 s and rarely helped.
const RELATIVE = /\b(today|tomorrow|tonight|yesterday|last night|(?:this|next|in the|the following) (?:morning|evening|afternoon|night))\b/i;

// A thread follows one matter across nights. Three or more excerpts from one night's written log are a bundle of unrelated notes.
function isBundle(issue: Issue, ctx: Ctx): boolean {
  const perNight = new Map<string | null, number>();
  for (const id of new Set(issue.entries.map((e) => e.id))) {
    const e = ctx.byId.get(id);
    if (e?.kind === "prose") perNight.set(e.morning, (perNight.get(e.morning) ?? 0) + 1);
  }
  return Math.max(0, ...perNight.values()) > 2;
}

export function problemsIn(r: Reading, ctx: Ctx): string[] {
  const out: string[] = [];
  const seen = new Set<string>(r.noIssue);
  const inIssue = new Set<string>();
  r.issues.forEach((issue, i) => {
    const name = `issue ${i + 1}`;
    const cited: Entry[] = [];
    for (const { id } of issue.entries) {
      seen.add(id);
      inIssue.add(id);
      const e = ctx.byId.get(id);
      if (e) cited.push(e);
      else out.push(`${name} cites unknown entry ${id}`);
    }
    if (isBundle(issue, ctx)) out.push(`${name} bundles unrelated entries; give each matter its own issue`);
    for (const t of [issue.summary, issue.action, ...issue.gaps]) {
      const bad = unsupported(t, cited);
      if (bad.length) out.push(`${name}: ${bad.map((b) => `"${b}"`).join(", ")} not found in its entries (${issue.entries.map((e) => e.id).join(", ")})`);
    }
    for (const q of [...issue.signals, ...issue.dates]) if (!quoted(q, issue, ctx)) out.push(`${name}: a quote from ${q.entryId} is not an exact copy`);
  });
  for (const [id, e] of ctx.byId) {
    // A finished event from an earlier shift needs no second model call; it is listed in notShown.
    if (!seen.has(id) && (e.status !== "resolved" || e.morning === ctx.morning)) out.push(`entry ${id} is missing from issues and noIssue`);
    else if (seen.has(id) && openStatus(e) && !inIssue.has(id)) out.push(`entry ${id} is ${e.status} and cannot be in noIssue`);
    else if (r.noIssue.includes(id) && !inIssue.has(id) && saysSomething(e)) out.push(`entry ${id} reports something and cannot be in noIssue`);
  }
  return out;
}

// ---- Dates ----

const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

// Resolve a date word against the entry it was written in, never against the requested morning.
export function possibleDates(d: Issue["dates"][number], e: Entry, tz: string): string[] {
  if (d.when === "date") return datesIn(d.quote, e.morning ?? d.value).slice(0, 1);
  if (!e.morning) return [];
  const written = e.kind === "event" ? localDate(new Date(e.at).toISOString(), tz) : null; // prose: only the shift is known
  if (d.when === "weekday") {
    const day = WEEKDAYS.indexOf(d.value.toLowerCase());
    if (day < 0) return [];
    let date = written ?? addDays(e.morning, -1);
    while (new Date(`${date}T00:00:00Z`).getUTCDay() !== day) date = addDays(date, 1);
    return [date];
  }
  if (d.when === "today") return [written ?? e.morning];
  // "Tomorrow" written before midnight is the coming morning. After midnight, or at an unknown hour, people mean either day.
  return written && written < e.morning ? [e.morning] : [e.morning, addDays(e.morning, 1)];
}

// ---- State and priority ----

// "I assume it is fine" is not a report that it is fine.
const ASSUMES = /\b(?:(?:i|we)(?:'m| am| are)? (?:just )?(?:assum(?:e|ed|ing)|guess|suppose)|presumably|hopefully)\b/i;

// Long excerpts, and any with a number in them, carry information; only a short greeting or sign-off may be set aside.
const saysSomething = (e: Entry) => e.kind === "prose" && (/\d/.test(e.text) || e.text.split(/\s+/).length >= 25);

const URGENT = ["person_at_risk", "guest_blocked", "active_hazard", "legal_reporting", "payment_uncollected"] as const;
const RANK = ["person_at_risk", "guest_blocked", "active_hazard", "legal_reporting", "dated_this_morning", "payment_uncollected"];

function assemble(issue: Issue, ctx: Ctx): Item | "closed_before" {
  const steps = issue.entries
    .filter((x, i, all) => ctx.byId.has(x.id) && all.findIndex((y) => y.id === x.id) === i)
    .map((x) => ({ entry: ctx.byId.get(x.id)!, effect: x.effect }))
    .map((s) => ((s.effect === "resolved" || s.effect === "info") && s.entry.kind === "prose" && ASSUMES.test(s.entry.text) ? { ...s, effect: "assumed_resolved" as const } : s))
    .sort((a, b) => a.entry.at - b.entry.at);
  const cited = steps.map((s) => s.entry);
  const flags: string[] = [];

  let open = false;
  let assumed = false;
  let closedBy: Entry | null = null;
  for (const { entry, effect } of steps) {
    // A record still marked unresolved or pending cannot close an issue, whatever the model says.
    if (openStatus(entry) || (effect !== "resolved" && effect !== "info")) {
      open = true;
      closedBy = null;
      assumed = effect === "assumed_resolved" && !openStatus(entry);
      if (entry.status === "resolved") flags.push(`${entry.id} is marked resolved, but its text leaves something to do.`);
    } else if (effect === "resolved") {
      open = assumed = false;
      closedBy = entry;
    }
  }
  if (assumed) flags.push("The log only assumes this is fine; nobody confirmed it.");

  const tonight = (e: Entry) => e.morning === ctx.morning;
  let state: State;
  if (cited.every(tonight)) state = "new_tonight";
  else if (open) state = "still_open";
  else if (closedBy && tonight(closedBy)) state = "newly_resolved";
  else if (cited.every((e) => e.morning === cited[0]!.morning)) return "closed_before";
  else state = "resolved_earlier";

  const last = cited.at(-1)!;
  if (state === "still_open" && !cited.some(tonight)) flags.push(`No update this shift; last mentioned ${last.morning ? `in the shift ending ${prettyDate(last.morning)}` : "on an unknown date"}.`);
  if (cited.some((e) => !e.morning)) flags.push("From a log section without a date.");

  let dueToday = false;
  if (open) {
    for (const d of issue.dates.filter((x) => quoted(x, issue, ctx))) {
      const e = ctx.byId.get(d.entryId)!;
      const days = possibleDates(d, e, ctx.tz);
      if (!days.length) continue;
      dueToday ||= days.includes(ctx.morning);
      const words = d.quote.trim().replace(/[.。]$/, "");
      if (days.length > 1) flags.push(`Date unclear: “${words}” was written overnight in the shift ending ${prettyDate(e.morning!)}, so it could mean ${days.map(prettyDate).join(" or ")}.`);
      else if (days[0]! < ctx.morning) flags.push(`“${words}” refers to ${prettyDate(days[0]!)}, which has passed.`);
      else if (d.when !== "date" && !datesIn(d.quote, ctx.morning).length) flags.push(`“${words}” refers to ${prettyDate(days[0]!)}.`);
    }
  }

  if (open) flags.push(...passedLimits(cited, ctx));
  if (open && !issue.action.trim()) flags.push("No outcome is recorded; check whether anything is still needed.");

  const signals = new Set(issue.signals.filter((s) => quoted(s, issue, ctx)).map((s) => s.signal));
  // The log's own category outranks the model here: an open compliance record is always a reporting duty.
  if (cited.some((e) => e.type === "compliance")) signals.add("legal_reporting");
  // The same goes for people: a medical or safety word in the log counts even when the model saw nothing.
  const danger = cited.filter(personAtRisk);
  if (danger.length) signals.add("person_at_risk");
  const urgent = URGENT.find((s) => signals.has(s));
  // Even a closed one comes first on its own morning: the manager must know that someone was hurt or ill.
  const closedDanger = !open && state === "new_tonight" && signals.has("person_at_risk");
  if (closedDanger) flags.unshift("Someone's health or safety was at risk. The log leaves nothing open; check how they are.");
  let priority: Priority = "pending";
  let why = "open";
  if (closedDanger) [priority, why] = ["act", "person_at_risk"];
  else if (!open) [priority, why] = ["fyi", "nothing_left_to_do"];
  else if (urgent) [priority, why] = ["act", urgent];
  else if (dueToday) [priority, why] = ["act", "dated_this_morning"];
  else if (assumed) [priority, why] = ["fyi", "assumed_resolved"];
  else if (signals.has("minor") && !cited.some(openStatus)) [priority, why] = ["fyi", "minor"];

  // Wording that fails the checks is replaced by the original text, never shipped.
  const [summary, action] = [issue.summary.trim(), open ? issue.action.trim() : ""];
  const says = [action, summary].filter(Boolean).join(" "); // the action comes first
  const ok = ![summary, action].some((t) => unsupported(t, cited).length);
  if (ok && RELATIVE.test(says)) flags.push("Words such as “tomorrow” count from the original entry, not from this handover.");
  if (!ok) flags.unshift("Shown in the original wording because the generated summary failed a source check.");
  flags.push(...issue.gaps.filter((g) => g.trim() && !unsupported(g, cited).length));
  const source = cited.map(original).join(" ");
  return { text: ok ? says : source, action: ok ? action : "", summary: ok ? summary : source, priority, state, refs: cited.map((e) => e.id), flags: [...new Set(flags)], why };
}

// "Within 48 hours" stated by an entry: if everything logged before it is already older than that at 07:00, say so.
function passedLimits(cited: Entry[], ctx: Ctx): string[] {
  const cutoff = Date.parse(`${ctx.morning}T07:00:00${ctx.tz}`);
  return cited.flatMap((e, i) => {
    const m = /\b(\d{1,3})[\s-]?(?:hours?|hrs?|h)\b/i.exec(e.text);
    if (!m || !/deadline|within|time limit|no later than/i.test(e.text)) return [];
    const earlier = cited.slice(0, i).filter((x) => x.morning);
    if (!earlier.length || cutoff - Math.max(...earlier.map((x) => x.at)) <= Number(m[1]) * 3_600_000) return [];
    return [`The ${m[1]}-hour limit has likely passed: this was first logged more than ${m[1]} hours before 07:00 on ${prettyDate(ctx.morning)}.`];
  });
}

// A finished record (such as a check-in) that no item shows is evidence for an open item about the same room and guest.
// It is added after state and priority are set, so it can only add a source.
function linkRecords(h: Handover, ctx: Ctx) {
  const shown = new Set(h.items.flatMap((i) => i.refs));
  for (const [id, e] of ctx.byId) {
    if (shown.has(id) || e.kind !== "event" || !e.room || !e.guest) continue;
    const names = squash(e.guest).split(" ").filter((w) => w.length > 2);
    const words = (x: Entry) => new Set(facts(x).match(/[\p{L}\p{N}]+/gu));
    for (const i of h.items) {
      if (i.priority === "fyi") continue;
      if (i.refs.some((r) => { const x = ctx.byId.get(r)!; const w = words(x); return x.kind === "prose" && w.has(squash(e.room!)) && names.some((n) => w.has(n)); })) i.refs = [...i.refs, id].sort((a, b) => ctx.byId.get(a)!.at - ctx.byId.get(b)!.at);
    }
  }
}

const original = (e: Entry) => `${e.room ? `Room ${e.room}: ` : ""}“${e.text || "no description"}”`;

// An entry the model left out still reaches the manager, in its own words.
const verbatim = (e: Entry): Issue => ({
  entries: [{ id: e.id, effect: e.status === "resolved" ? "info" : "opened" }],
  summary: original(e),
  action: "",
  signals: [],
  dates: [],
  gaps: ["Not interpreted automatically; read the original."],
});

const PRIORITY = { act: 0, pending: 1, fyi: 2 };
const STATE = { new_tonight: 0, still_open: 1, newly_resolved: 2, resolved_earlier: 3 };
const rank = (i: Item) => (RANK.indexOf(i.why) + 10) % 10; // unlisted reasons sort last

export async function buildHandover(req: HandoverRequest, log: Log, complete: Complete, chain: string[]): Promise<Handover> {
  const morning = req.morningDate;
  const { entries: all, undatedHeadings } = toEntries(req);
  const warnings: string[] = [];
  const result: Handover = { morningDate: morning, items: [], sources: {}, warnings, notShown: [], secondCheck: "not_done", writtenBy: null };

  // Everything after the cutoff goes before the model sees anything, so later facts cannot leak in.
  const entries = all.filter((e) => e.morning === null || e.morning <= morning);
  log("input.read", { events: req.events.length, prose: all.filter((e) => e.kind === "prose").length, visible: entries.length, afterCutoff: all.length - entries.length });

  if (!entries.length) {
    warnings.push(all.length ? `No entries up to 07:00 on ${prettyDate(morning)}; verify the feed and the date.` : "No input received; verify the feed.");
    return result;
  }

  const copies = new Map<string, number>();
  for (const e of entries) {
    const n = (copies.get(e.id) ?? 0) + 1;
    copies.set(e.id, n);
    if (n > 1) {
      warnings.push(`Event ID ${e.id} is used more than once; each entry is kept separately.`);
      e.id = `${e.id}#${n}`;
    }
  }

  const nights = new Set(entries.flatMap((e) => e.morning ?? []));
  if (!nights.has(morning)) warnings.push(`Nothing was logged for the shift ending ${prettyDate(morning)}. This is not an all-clear; verify the feed.`);
  const first = [...nights].sort()[0];
  const missing: string[] = [];
  if (first) for (let d = first; d < morning && missing.length < 31; d = addDays(d, 1)) if (!nights.has(d)) missing.push(prettyDate(d));
  if (missing.length) warnings.push(`No log for the shift ending ${missing.join(", ")}; updates may be missing.`);
  if (undatedHeadings.length) warnings.push("Part of the written log has no readable date, so its entries could not be placed on a night.");
  for (const e of entries)
    if (e.kind === "event" && !["resolved", "unresolved", "pending"].includes(e.status ?? "")) warnings.push(`${e.id} has no known status (${e.status ? `"${e.status}"` : "empty"}).`);

  const ctx: Ctx = { byId: new Map(entries.map((e) => [e.id, e])), morning, tz: req.hotel.timezone };
  const { reading, model } = await read(entries, (r) => problemsIn(r, ctx), log, complete, chain);

  result.writtenBy = model;

  const issues = reading.issues.filter((i) => i.entries.some((e) => ctx.byId.has(e.id)) && !isBundle(i, ctx)); // a bundle's entries are shown one by one below
  const covered = new Set(issues.flatMap((i) => i.entries.map((e) => e.id)));
  for (const e of entries) {
    if (covered.has(e.id)) continue;
    if (reading.noIssue.includes(e.id) && !openStatus(e) && !saysSomething(e) && !personAtRisk(e)) result.notShown.push({ ref: e.id, reason: "read as containing nothing to report" });
    else {
      issues.push(verbatim(e));
      log("entry.uncovered", { ref: e.id });
    }
  }

  for (const issue of issues) {
    const item = assemble(issue, ctx);
    if (item === "closed_before") for (const { id } of issue.entries) result.notShown.push({ ref: id, reason: "completed in an earlier shift" });
    else result.items.push(item);
  }
  linkRecords(result, ctx);
  result.items.sort((a, b) => PRIORITY[a.priority] - PRIORITY[b.priority] || rank(a) - rank(b) || STATE[a.state] - STATE[b.state] || a.refs[0]!.localeCompare(b.refs[0]!));
  for (const i of result.items) log("item", { refs: i.refs, state: i.state, priority: i.priority, why: i.why, flags: i.flags.length });

  const shown = new Set(result.items.flatMap((i) => i.refs));
  result.notShown = result.notShown.filter((n, i, a) => ctx.byId.has(n.ref) && !shown.has(n.ref) && a.findIndex((x) => x.ref === n.ref) === i);
  for (const e of entries)
    result.sources[e.id] = { text: e.text, kind: e.kind, shiftEnding: e.morning, time: e.time, ...(e.kind === "event" && { type: e.type, room: e.room, guest: e.guest, status: e.status }) };
  log("handover.built", { model, items: result.items.length, notShown: result.notShown.length, warnings: warnings.length });
  return result;
}
