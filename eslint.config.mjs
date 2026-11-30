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
    // Evidence kept with the docs (measurement scripts and their output), not source.
    "docs/studio/perf/**",
    // Relief's runtime, fetched by scripts/fetch-depth-model.mjs (third-party, minified, not committed).
    "public/studio/depth/**",
  ]),
]);

export default eslintConfig;
