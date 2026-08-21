import { build } from "esbuild";
import { mkdir } from "node:fs/promises";

await mkdir("js/vendor", { recursive: true });

await build({
  stdin: {
    contents: `import { createClient } from "@supabase/supabase-js";
window.supabase = { createClient };`,
    resolveDir: process.cwd(),
    sourcefile: "supabase-browser-entry.js",
    loader: "js"
  },
  outfile: "js/vendor/supabase.js",
  bundle: true,
  minify: true,
  format: "iife",
  target: ["es2020"],
  legalComments: "none"
});

console.log("Namu Legacy: Supabase client bundled locally.");
