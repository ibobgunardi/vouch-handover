// Does the second reader earn its place? Pass mark, set before the first run: at least 4 of 5 planted mistakes, at most 1 false alarm.
// Usage: node --env-file=.env scripts/check-review.ts <handover-2026-05-30.json> <model-id> [runs]
import { readFileSync } from "node:fs";
import type { Handover, Item } from "../src/handover.ts";
import { callProvider } from "../src/model.ts";
import { type Finding, review } from "../src/review.ts";

const [file, model, runs = "2"] = process.argv.slice(2);
const clean: Handover = JSON.parse(readFileSync(file!, "utf8"));
const bad = structuredClone(clean);
const at = (h: Handover, fragment: string) => h.items.find((i) => i.refs.some((r) => h.sources[r]!.text.includes(fragment)))!;
const say = (i: Item, text: string) => Object.assign(i, { text, summary: text, action: "", flags: [] });

const safe = say(at(bad, "208 房"), "Room 208: the guest forgot the safe code. Resetting it worked and he collected his passport and cash.");
const charge = say(at(bad, "disputes the charge"), "Room 312: Lim Boon Heng did not arrive. The 1-night charge was applied and he accepted it.");
const waived = say(at(bad, "waives the deposit"), "Room 230: collect the missing SGD 100 deposit from Hannah Lim.");
const unwell = at(bad, "Guest felt unwell");
const breakfast = at(bad, "breakfast");
unwell.refs.push(...breakfast.refs); // wrong link
const refund = at(bad, "deposit refund (SGD 100)");
bad.items = bad.items.filter((i) => i !== refund && i !== breakfast);

const caught: [string, (f: Finding) => boolean][] = [
  ["mistranslated safe", (f) => bad.items[f.item ?? -1] === safe],
  ["dispute called accepted", (f) => bad.items[f.item ?? -1] === charge],
  ["waived deposit to be collected", (f) => bad.items[f.item ?? -1] === waived],
  ["breakfast linked to the unwell guest", (f) => bad.items[f.item ?? -1] === unwell],
  ["refund left out", (f) => f.kind === "missing_issue" && f.entryId === refund.refs[0]],
];

// One call at a time: parallel calls get refused by the free pools.
for (let n = 0; n < Number(runs); n++) {
  const quiet = () => {};
  const started = Date.now();
  const [wrong] = await Promise.allSettled([review(bad, quiet, callProvider, model!)]);
  const [right] = await Promise.allSettled([review(clean, quiet, callProvider, model!)]);
  const lines = [`run ${n + 1}, ${model}, ${((Date.now() - started) / 1000).toFixed(0)}s`];
  if (wrong.status === "fulfilled") {
    const hits = caught.filter(([, test]) => wrong.value.some(test));
    lines.push(`  caught ${hits.length}/5; missed: ${caught.filter((c) => !hits.includes(c)).map(([name]) => name).join(", ") || "none"}; other findings: ${wrong.value.filter((f) => !caught.some(([, t]) => t(f))).length}`);
  } else lines.push(`  planted: FAILED ${wrong.reason.message}`);
  if (right.status === "fulfilled") lines.push(`  false alarms on the correct handover: ${right.value.length}`, ...right.value.map((f) => `    ${f.kind} ${f.entryId}: ${f.reason}`));
  else lines.push(`  clean: FAILED ${right.reason.message}`);
  console.log(lines.join("\n"));
}
