// Runs the real model against the answer key. Usage: npm run test:live -- [model-id...] [YYYY-MM-DD] [-v]
import { readFileSync } from "node:fs";
import { buildHandover, type Item } from "../src/handover.ts";
import { type Complete, callProvider, models } from "../src/model.ts";
import { answerKey, type Expected } from "../test/answer-key.ts";

const file = JSON.parse(readFileSync("public/data/events.json", "utf8"));
const proseText = readFileSync("public/data/night-logs.md", "utf8");
const args = process.argv.slice(2);
const verbose = args.includes("-v");
const only = args.find((a) => /^\d{4}-/.test(a));
const picked = args.filter((a) => !a.startsWith("-") && a !== only);
const chain = picked.length ? picked : models();
// --replay=file scores a saved model answer without calling the provider.
const replay = args.find((a) => a.startsWith("--replay="))?.slice(9);
const complete: Complete = replay ? async () => readFileSync(replay, "utf8") : callProvider;
let failed = 0;

async function check(morningDate: string, expected: Expected[]) {
  const out: string[] = [];
  const say = (...x: unknown[]) => void out.push(x.map(String).join(" "));
  const started = Date.now();
  const steps: string[] = [];
  const log = (step: string, d: Record<string, unknown> = {}) => void (step.startsWith("model.") && steps.push(`${step} ${JSON.stringify(d)}`));
  try {
    const h = await buildHandover({ hotel: file.hotel, events: file.events, proseText, morningDate }, log, complete, chain);
    const wrong: string[] = [];
    for (const x of expected) {
      // Every source must be cited. Several items may share them (two passport items are as correct as one), but each must be right.
      const has = (i: Item, fragment: string) => i.refs.some((r) => h.sources[r]!.text.includes(fragment));
      const right = h.items.filter((i) => i.state === x.state && x.priority.includes(i.priority));
      const cites = (items: Item[]) => (x.refs ?? []).every((r) => items.some((i) => i.refs.includes(r))) && (!x.prose || items.some((i) => has(i, x.prose!)));
      const mine = h.items.filter((i) => (x.refs ?? []).some((r) => i.refs.includes(r)) || (x.prose && has(i, x.prose)));
      if (!cites(right)) wrong.push(`${x.name}: want ${x.priority}/${x.state}, got ${mine.map((i) => `${i.priority}/${i.state} [${i.refs}]`).join(" + ") || "nothing"}`);
    }
    failed += wrong.length;
    say(`\n${morningDate}: ${expected.length - wrong.length}/${expected.length} correct, ${h.items.length} items, ${((Date.now() - started) / 1000).toFixed(0)}s`);
    for (const w of wrong) say("  ✗", w);
    if (verbose) for (const i of h.items) say(`  [${i.priority}/${i.state}] ${i.text}\n     refs ${i.refs.join(", ")}${i.flags.map((f) => `\n     ! ${f}`).join("")}`);
    if (verbose) say("  not shown:", h.notShown.map((n) => n.ref).join(", "), "\n  warnings:", h.warnings);
  } catch (e) {
    failed++;
    say(`\n${morningDate}: FAILED, ${(e as Error).message}`);
  }
  for (const s of steps) say("  ", s);
  console.log(out.join("\n"));
}

await Promise.all(Object.entries(answerKey).filter(([m]) => !only || m === only).map(([m, x]) => check(m, x)));
process.exitCode = failed ? 1 : 0;
