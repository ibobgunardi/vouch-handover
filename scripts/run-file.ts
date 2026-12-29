// Prints the handover for any request body saved as JSON: node --env-file=.env scripts/run-file.ts file.json [model-id]
import { readFileSync } from "node:fs";
import { buildHandover } from "../src/handover.ts";
import { requestSchema } from "../src/input.ts";
import { callProvider, models } from "../src/model.ts";

const [file, model] = process.argv.slice(2).filter((a) => a !== "--json");
const asJson = process.argv.includes("--json");
const req = requestSchema.parse(JSON.parse(readFileSync(file!, "utf8")));
const h = await buildHandover(req, (step, d) => step.startsWith("model.") && console.error(step, JSON.stringify(d)), callProvider, model ? [model] : models());
if (asJson) console.log(JSON.stringify(h, null, 1));
else for (const i of h.items) console.log(`[${i.priority}/${i.state}] ${i.text}\n   refs ${i.refs.join(", ")}${i.flags.map((f) => `\n   ! ${f}`).join("")}`);
if (!asJson) console.log("not shown:", h.notShown.map((n) => `${n.ref} (${n.reason})`).join(", "), "\nwarnings:", h.warnings);
