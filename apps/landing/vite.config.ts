// @effect-diagnostics nodeBuiltinImport:off -- Vite loads this config synchronously in Node before any app code runs.
import { readFileSync } from "node:fs";
import path from "node:path";
import { plugin as prerender } from "effect/ui/html/HtmlServerVite";
import { defineConfig } from "vite";
import type { Plugin } from "vite";

const themeBeforeTheFirstPaint = (): Plugin => ({
  name: "reeve-theme-before-the-first-paint",
  transformIndexHtml: () => [
    {
      tag: "script",
      children: readFileSync(path.join(import.meta.dirname, "../web/public/theme.js"), "utf-8"),
      injectTo: "head",
    },
  ],
});

export default defineConfig({
  base: "/reeve/",
  plugins: [themeBeforeTheFirstPaint(), prerender({ entry: "/src/page/entry.server.ts" })],
  build: { target: "es2024" },
  server: { port: 5630, strictPort: true },
});
