import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Owned by other agents; never part of the app build.
    "samples/**",
    "spikes/**",
    // Generated or copied at install/build time.
    "public/pdfjs/**",
    "src/app/.well-known/**",
    ".workflow-data/**",
    ".data/**",
  ]),
]);

export default eslintConfig;
