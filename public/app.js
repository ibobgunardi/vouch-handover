const $ = (id) => document.getElementById(id);
// All log text goes through textContent, so HTML in an entry is shown, never run.
const el = (tag, cls, text, ...kids) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  n.append(...kids.filter(Boolean));
  return n;
};
const button = (cls, text, onclick) => Object.assign(el("button", cls, text), { type: "button", onclick });
const day = (iso, o = { weekday: "short", day: "numeric", month: "short" }) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { timeZone: "UTC", ...o });
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

const GROUPS = [["act", "Act now"], ["pending", "Pending"], ["fyi", "For information"]];
// What the reader should know before opening an item, taken from its flags. First match wins.
const HINTS = [["health or safety was at risk", "check how they are"], ["Second check disagrees", "second check disagrees"], ["-hour limit has likely passed", "deadline has likely passed"], ["Date unclear", "date unclear"], ["is marked resolved", "marked resolved, but not finished"], ["only assumes", "assumed solved, not confirmed"], ["original wording", "shown in the original words"], ["without a date", "night unknown"]];
const WHY = {
  person_at_risk: "someone's health or safety was at risk",
  guest_blocked: "a guest cannot reach their belongings, room or documents",
  active_hazard: "the log describes a hazard that is still active",
  legal_reporting: "a report to the authorities is outstanding",
  payment_uncollected: "money owed has not been collected",
  dated_this_morning: "a date in the log may fall on this morning",
  open: "it is open, with nothing urgent stated in the log",
  minor: "it is a small matter that can wait",
  assumed_resolved: "the log assumes it is over, but nobody confirmed it",
  nothing_left_to_do: "the log leaves nothing to do",
};

let feed, handover, selected = -1, current = 0, tourStep = -1, requestId = "";

async function getFeed() {
  const [events, prose] = await Promise.all(["data/events.json", "data/night-logs.md"].map((u) => fetch(u)));
  if (!events.ok || !prose.ok) throw new Error("The hotel log could not be loaded.");
  const { hotel, events: list } = await events.json();
  return { hotel, events: list, proseText: await prose.text() };
}

// ---- One item ----

const isStale = (f) => f.startsWith("No update this shift");
function roomOf(i) {
  const known = [...new Set(i.refs.map((r) => handover.sources[r].room).filter(Boolean))];
  const named = [...i.text.matchAll(/\brooms? ((?:\d+[A-Z]?(?:,? and |, )?)+)/gi)].flatMap((m) => m[1].match(/\d+[A-Z]?/gi));
  const many = [...new Set(named)];
  if (known.length > 1 || (!known.length && many.length > 1)) return [String(Math.max(known.length, many.length)), "rooms"];
  if (many.length > 2) return [String(new Set([...known, ...many]).size), "rooms"];
  const one = known[0] ?? many[0];
  return one ? [one, "room"] : ["–", "hotel"];
}

const isOriginal = (i) => i.flags.some((f) => f.startsWith("Shown in the original wording")) || i.summary.includes("“" + handover.sources[i.refs[0]].text + "”");
function titleOf(i, room, unit) {
  if (isOriginal(i)) return unit === "room" ? `Read the log entry for room ${room}` : `Read this log entry: ${handover.sources[i.refs[0]].text}`;
  return (i.action || i.summary).replace(/\.$/, "");
}

function progress(i) {
  const first = handover.sources[i.refs[0]].shiftEnding;
  const state = { still_open: first ? `Open since ${day(first)}` : "Still open", new_tonight: i.why === "nothing_left_to_do" ? "Done tonight" : "New tonight", newly_resolved: "Resolved overnight", resolved_earlier: "Resolved earlier" }[i.state];
  const hint = HINTS.find(([mark]) => i.flags.some((f) => f.includes(mark)))?.[1];
  return el("span", "progress", state, hint ? el("span", "hint", `, ${hint}`) : null);
}

function item(i, n) {
  const [room, unit] = roomOf(i);
  const head = button("row", null, () => select(n === selected ? -1 : n));
  head.dataset.n = n;
  head.setAttribute("aria-expanded", "false");
  head.setAttribute("aria-controls", `item-${n}`);
  head.append(
    el("span", `key ${unit === "hotel" ? "none" : ""}`, unit === "hotel" ? "Hotel" : room, unit === "rooms" ? el("small", "", "rooms") : null),
    el("span", "words", null, el("span", "title", titleOf(i, room, unit)), progress(i)),
    el("span", "chevron"),
  );
  return el("li", "item", null, head, Object.assign(el("div", "body"), { id: `item-${n}`, hidden: true }));
}

function entry(id) {
  const s = handover.sources[id];
  const when = s.shiftEnding ? `Night to ${day(s.shiftEnding)}${s.time ? `, ${s.time}` : ""}` : "Night unknown";
  const from = [s.kind === "prose" ? "Handwritten log" : "System record", s.room && `room ${s.room}`, s.guest, s.status && `marked ${s.status}`, id];
  return el("li", "", null, el("div", "when", when), el("div", "from", from.filter(Boolean).join(", ")), el("blockquote", "", s.text || "(no description)"));
}

function detail(i) {
  const notes = i.flags.filter((f) => !isStale(f) && !f.startsWith("Shown in the original wording"));
  return [
    isOriginal(i) ? el("p", "", "This entry could not be summarised reliably, so it is shown exactly as it was written.") : i.action ? el("p", "", i.summary) : null,
    notes.length ? el("ul", "notes", null, ...notes.map((f) => el("li", "", f))) : null,
    el("h3", "", i.refs.length > 1 ? `From the log, ${i.refs.length} entries` : "From the log"),
    el("ol", "thread", null, ...i.refs.map(entry)),
    el("p", "why", `Under “${GROUPS.find(([k]) => k === i.priority)[1]}” because ${WHY[i.why] ?? i.why}.`),
  ].filter(Boolean);
}

// One item is open at a time, in place, so the page keeps a single scroll.
function select(n) {
  selected = n;
  document.querySelectorAll(".row").forEach((r) => {
    const open = Number(r.dataset.n) === n;
    const body = r.nextElementSibling;
    r.setAttribute("aria-expanded", String(open));
    body.hidden = !open;
    body.replaceChildren(...(open ? detail(handover.items[n]) : []));
    if (open) r.closest("details")?.setAttribute("open", "");
  });
}

// ---- The page ----

function headline(items) {
  const act = items.filter((i) => i.priority === "act").length;
  const solved = items.filter((i) => i.state === "newly_resolved").length;
  const main = !items.length ? "Nothing could be reported" : act ? `${plural(act, "thing needs", "things need")} action first` : "Nothing is marked urgent";
  const rest = [`${items.filter((i) => i.priority === "pending").length} pending`, `${items.filter((i) => i.state === "new_tonight").length} new tonight`, solved && `${solved} resolved overnight`];
  return [main, items.length ? rest.filter(Boolean).join(", ") : "See the warning below and check the log feed."];
}

function render() {
  const h = handover;
  const [main, sub] = headline(h.items);
  const groups = GROUPS.map(([key, title]) => {
    const items = h.items.map((i, n) => [i, n]).filter(([i]) => i.priority === key);
    if (!items.length) return "";
    const rows = el("ul", "items", null, ...items.map(([i, n]) => item(i, n)));
    const name = [title, el("span", "count", items.length)];
    // Nothing here needs a decision, so it stays folded until someone wants it.
    return key === "fyi" ? el("details", `group ${key}`, null, el("summary", "", null, el("h2", "", null, ...name)), rows) : el("section", `group ${key}`, null, el("h2", "", null, ...name), rows);
  });
  const kv = (pairs) => el("dl", "kv", null, ...pairs.flatMap(([k, v]) => [el("dt", "", k), el("dd", "", v)]));
  $("main").replaceChildren(
    el("h1", "headline", main), el("p", "sub", sub),
    h.items.length && h.secondCheck !== "done" ? el("p", "warn", "The second check did not run for this handover. Compare each item with the log before acting.") : "",
    ...h.warnings.map((w) => el("p", "warn", w)),
    ...groups,
    h.notShown.length ? Object.assign(el("details", "more", null, el("summary", "", `${plural(h.notShown.length, "log entry", "log entries")} not listed above`), el("p", "sub", "Finished in an earlier shift, or nothing to report. Kept here so nothing disappears silently."), el("ol", "thread", null, ...h.notShown.map((x) => entry(x.ref)))), { id: "left-out" }) : "",
    h.items.length ? Object.assign(el("details", "more", null, el("summary", "", "How this handover was made"), kv([
      ["Log read by", h.writtenBy ?? "no model needed"],
      ["Second check", h.secondCheck === "done" ? "Done. A second AI pass compared every item with the log." : "Not done this time. Rely on the original entries."],
      ["Decided by code", "Cut-off at 07:00, dates, open or resolved, priority, and whether each number and name exists in the log"],
      ["Request ID", requestId || "n/a"],
      ["API", `POST ${location.origin}/handover`],
    ])), { id: "made" }) : "",
  );
  selected = -1;
  $("tour-start").hidden = !h.items.length;
}

function markMorning() {
  $("mornings").replaceChildren(...feed.mornings.map((m) => {
    const b = button("", day(m), () => { $("date").value = m; load(); });
    b.setAttribute("aria-pressed", String(m === $("date").value));
    return b;
  }));
}

// Shortcut buttons: every morning from the first logged shift to the last, so a night known only from prose is included.
function morningsIn(f) {
  const shift = (Number(f.hotel.timezone.slice(0, 3)) - 7) * 3600e3 + 86400e3 - 1;
  const at = f.events.map((e) => Date.parse(e.timestamp) + shift);
  const first = Math.floor(Math.min(...at) / 86400e3);
  const last = Math.floor(Math.max(...at) / 86400e3);
  return Array.from({ length: Math.min(last - first + 1, 7) }, (_, n) => new Date((last - n) * 86400e3).toISOString().slice(0, 10)).reverse();
}

async function load() {
  const mine = ++current;
  endTour();
  $("tour-start").hidden = true;
  const started = Date.now();
  const note = el("p", "sub", "Reading the night's log…");
  const clock = setInterval(() => {
    const s = Math.round((Date.now() - started) / 1000);
    if (s >= 3) note.textContent = `Reading every entry and linking it across nights… ${s} s. A log seen for the first time takes about a minute.`;
  }, 1000);
  $("main").replaceChildren(el("h1", "headline", "Preparing the handover"), note, ...Array.from({ length: 6 }, () => el("div", "bone")));
  $("status").textContent = "Preparing the handover";
  try {
    if (!feed) {
      const f = await getFeed();
      feed = { ...f, mornings: morningsIn(f) };
      $("date").value ||= feed.mornings.at(-1);
    }
    const morningDate = $("date").value;
    markMorning();
    $("hotel").textContent = feed.hotel.name;
    $("shift").textContent = `Shift ending ${day(morningDate, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}, 07:00`;
    const { hotel, events, proseText } = feed;
    const res = await fetch("handover", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ hotel, events, proseText, morningDate }), signal: AbortSignal.timeout(290_000) });
    const body = await res.json().catch(() => null);
    if (!res.ok || !body?.items) throw new Error(body?.error ? `${body.error}${body.requestId ? ` (request ${body.requestId})` : ""}` : `The service answered ${res.status}.`);
    if (mine !== current) return;
    handover = body;
    requestId = res.headers.get("X-Request-Id") ?? "";
    render();
    $("status").textContent = `Handover ready. ${headline(body.items)[0]}.`;
  } catch (e) {
    if (mine !== current) return;
    const text = e.name === "TimeoutError" ? "The handover took too long." : e.message;
    $("status").textContent = `Failed. ${text}`;
    $("main").replaceChildren(el("div", "state failed", null, el("h1", "headline", "No handover yet"), el("p", "", text), button("btn", "Retry", load)));
  } finally {
    clearInterval(clock);
  }
}

// ---- Tour: finds its examples by what the handover contains, so it works for any night ----

const find = (test) => handover.items.findIndex(test);
const TOUR = [
  { title: "The first minute", text: "The list is ordered by what to do first, not by when it happened. Each line is one issue, even when it spans several nights. Open one to see where it comes from.", at: () => 0 },
  { title: "One issue, followed across nights", text: "The system records and the handwritten log are joined into one thread. Read the log entries from top to bottom.", at: () => find((i) => i.refs.length > 2 && i.priority !== "fyi" && new Set(i.refs.map((r) => handover.sources[r].kind)).size > 1) },
  { title: "Not only in English", text: "This entry was not written in English. The original wording stays next to the summary, so anyone can verify it.", at: () => find((i) => i.refs.some((r) => /[^\u0000-\u024F\u2000-\u2BFF]{4}/.test(handover.sources[r].text)) && i.priority === "act") },
  { title: "Unclear dates stay unclear", text: "“Tomorrow” written after midnight can mean two days. Both are shown, counted from the original entry, never moved to today.", at: () => handover.items.findLastIndex((i) => i.flags.some((f) => f.startsWith("Date unclear"))) },
  { title: "A status that does not match", text: "The record says resolved, but its own text leaves something to do. The item stays open and says why.", at: () => find((i) => i.flags.some((f) => f.includes("is marked resolved"))) },
  { title: "A message from a guest is not a command", text: "Anything a guest writes is data. It is reported for review and never followed, whoever it claims to come from.", at: () => find((i) => i.refs.some((r) => handover.sources[r].type === "guest_message")) },
  { title: "“It sorted itself out”", text: "The writer assumed this was over. Nobody confirmed it, so it is not reported as resolved.", at: () => find((i) => i.why === "assumed_resolved") },
  { title: "Nothing disappears silently", text: "Entries that did not become items are listed here with their original text.", section: "left-out" },
  { title: "How it was made", text: "Which model read the log, whether the second check ran, and the request ID that finds this handover in the server logs.", section: "made" },
];

function showTour(n, step = 1) {
  while (TOUR[n] && (TOUR[n].section ? !$(TOUR[n].section) : TOUR[n].at() < 0)) n += step;
  if (!TOUR[n]) return endTour();
  tourStep = n;
  const s = TOUR[n];
  if (s.section) { $(s.section).open = true; $(s.section).scrollIntoView({ block: "center" }); }
  else { select(s.at()); document.querySelector(".row[aria-expanded=true]").scrollIntoView({ block: "start" }); }
  const last = n === TOUR.length - 1;
  const next = button("btn", last ? "Finish" : "Next", () => showTour(n + 1));
  $("tour").replaceChildren(el("small", "", `${n + 1} of ${TOUR.length}`), el("strong", "", s.title), el("p", "", s.text),
    el("div", "", null, next, n ? button("btn ghost", "Back", () => showTour(n - 1, -1)) : null, last ? null : button("btn ghost end", "End tour", endTour)));
  $("tour").hidden = false;
  next.focus({ preventScroll: true });
}
function endTour() { tourStep = -1; $("tour").hidden = true; }

$("tour-start").onclick = () => showTour(0);
$("form").onsubmit = (e) => e.preventDefault();
$("date").onchange = () => $("date").value && load();
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && tourStep >= 0) return endTour();
  const from = e.target.closest?.(".row");
  if (!from || !["ArrowDown", "ArrowUp"].includes(e.key)) return;
  const all = [...document.querySelectorAll(".row")].filter((r) => r.offsetParent);
  const to = all[all.indexOf(from) + (e.key === "ArrowDown" ? 1 : -1)];
  if (to) { e.preventDefault(); to.focus(); }
});
load();
