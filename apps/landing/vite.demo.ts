// @effect-diagnostics nodeBuiltinImport:off -- Vite loads this config synchronously in Node before any app code runs.
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CONTRACT, VERSION } from "@reeve/engine";
import { defineConfig, mergeConfig } from "vite";
import web from "../web/vite.config.ts";

const here = import.meta.dirname;

const inPage = (file: string) => path.join(here, "src/demo/node", file);

const ofTheEngine = createRequire(path.join(here, "../../packages/engine/package.json"));

const own = createRequire(import.meta.url);

const scheduleBuild = (file: string) => ofTheEngine.resolve(`@rschedule/${file}`);

const INSTEAD = {
  "node:child_process": inPage("child-process.ts"),
  "node:crypto": inPage("crypto.ts"),
  "node:fs": inPage("fs.ts"),
  "node:os": inPage("os.ts"),
  "node:path": fileURLToPath(import.meta.resolve("pathe")),
  "node:sqlite": inPage("sqlite.ts"),
  "node:url": inPage("url.ts"),
  "@rschedule/core": scheduleBuild("core/umd/main.js"),
  "@rschedule/core/generators": scheduleBuild("core/umd/generators.js"),
  "@rschedule/core/rules/ICAL_RULES": scheduleBuild("core/umd/rules.js"),
  "@rschedule/standard-date-adapter": scheduleBuild("standard-date-adapter/umd/main.js"),
  events: own.resolve("events/"),
  stream: inPage("stream.ts"),
  timers: inPage("timers.ts"),
};

export default mergeConfig(
  web,
  defineConfig({
    root: path.join(here, "demo"),
    base: "/reeve/demo/",
    publicDir: path.join(here, "../web/public"),
    define: {
      "process.env.REEVE_BUILD": JSON.stringify(VERSION),
      "process.env.REEVE_CONTRACT": JSON.stringify(CONTRACT),
    },
    resolve: {
      alias: Object.entries(INSTEAD).map(([module, replacement]) => ({
        find: new RegExp(`^${module}$`, "u"),
        replacement,
      })),
    },
    optimizeDeps: { exclude: ["@sqlite.org/sqlite-wasm"] },
    build: { outDir: path.join(here, "dist/demo"), emptyOutDir: true },
  }),
);
