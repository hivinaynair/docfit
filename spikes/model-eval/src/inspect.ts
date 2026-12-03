/** Usage: npx tsx src/inspect.ts <file.docx> [--json] — prints detector candidates and the rendered view. */
import { readFileSync } from "node:fs";
import { detect } from "./detect.ts";

const file = process.argv[2];
if (!file) {
  console.error("usage: npx tsx src/inspect.ts <file.docx> [--json]");
  process.exit(1);
}
const { candidates, rendered } = await detect(readFileSync(file));
if (process.argv.includes("--json")) {
  console.log(JSON.stringify({ candidates, rendered }, null, 1));
} else {
  console.log(`== ${candidates.length} candidates ==`);
  for (const c of candidates) {
    const loc = c.scope === "inline" ? `${c.path} [${c.start}-${c.end}] runs ${c.runs?.join("-")}` : c.path;
    console.log(
      `${c.id.padEnd(4)} ${c.rule.padEnd(12)} ${JSON.stringify(c.text).slice(0, 40).padEnd(40)} hint=${JSON.stringify(c.hint ?? "")}${c.underlined ? " UL" : ""}  @ ${loc}`,
    );
    console.log(`       …${c.context.before.slice(-40)} ▮ ${c.context.after.slice(0, 40)}…`);
  }
  console.log(`\n== rendered (${rendered.length} chars ≈ ${Math.round(rendered.length / 3.5)} tokens) ==\n${rendered}`);
}
