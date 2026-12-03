// Fails the build if the test-only fake sign-in made it into the production output.
// See src/lib/server/fake-session.ts for the other guards.
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

const NEEDLES = ["docfit_fake_user", "DOCFIT_FAKE_AUTH"];
const ROOT = ".next";
const SKIP = new Set(["cache", "dev", "types"]);
const hits = [];

function walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) {
      if (!SKIP.has(name)) walk(p);
    } else if (/\.(js|mjs|cjs|json|html|rsc|txt|map)$/.test(name) && st.size < 50_000_000) {
      const text = readFileSync(p, "utf8");
      for (const n of NEEDLES) if (text.includes(n)) hits.push(`${p}: ${n}`);
    }
  }
}

walk(ROOT);
if (hits.length) {
  console.error("Build check failed: test-only sign-in code is in the production build:\n" + hits.join("\n"));
  process.exit(1);
}
console.log("Build check passed: no test-only sign-in code in the build.");
