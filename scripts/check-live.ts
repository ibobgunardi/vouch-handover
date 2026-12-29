// Runs the real model against the answer key. Usage: npm run test:live [-- model-id] [-- -v]
import { readFileSync } from "node:fs";
import { buildHandover } from "../src/handover.ts";
import { models, openRouter } from "../src/model.ts";
import { answerKey } from "../test/answer-key.ts";

const file = JSON.parse(readFileSync("public/data/events.json", "utf8"));
const proseText = readFileSync("public/data/night-logs.md", "utf8");
const args = process.argv.slice(2);
const verbose = args.includes("-v");
const picked = args.filter((a) => a !== "-v");
const chain = picked.length ? picked : models();
let failed = 0;

for (const [morningDate, expected] of Object.entries(answerKey)) {
  const started = Date.now();
  const steps: string[] = [];
  const log = (step: string, d: Record<string, unknown> = {}) => void (step.startsWith("model.") && steps.push(`${step} ${JSON.stringify(d)}`));
  try {
    const h = await buildHandover({ hotel: file.hotel, events: file.events, proseText, morningDate }, log, openRouter, chain);
    const wrong: string[] = [];
    for (const x of expected) {
      const hits = h.items.filter((i) => (x.refs ?? []).every((r) => i.refs.includes(r)) && (!x.prose || i.refs.some((r) => h.sources[r]!.text.includes(x.prose!))));
      if (!hits.length) wrong.push(`${x.name}: no item cites all its sources`);
      else if (!hits.some((i) => i.state === x.state && x.priority.includes(i.priority))) wrong.push(`${x.name}: got ${hits.map((i) => `${i.priority}/${i.state} (${i.why})`).join(", ")}, want ${x.priority}/${x.state}`);
    }
    failed += wrong.length;
    console.log(`\n${morningDate}: ${expected.length - wrong.length}/${expected.length} correct, ${h.items.length} items, ${((Date.now() - started) / 1000).toFixed(0)}s`);
    for (const w of wrong) console.log("  ✗", w);
    if (verbose) for (const i of h.items) console.log(`  [${i.priority}/${i.state}] ${i.text}\n     refs ${i.refs.join(", ")}${i.flags.map((f) => `\n     ! ${f}`).join("")}`);
    if (verbose) console.log("  not shown:", h.notShown.map((n) => n.ref).join(", "), "\n  warnings:", h.warnings);
  } catch (e) {
    failed++;
    console.log(`\n${morningDate}: FAILED, ${(e as Error).message}`);
  }
  for (const s of steps) console.log("  ", s);
}
process.exitCode = failed ? 1 : 0;
