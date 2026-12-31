import { CONTRACT, VERSION } from "@reeve/engine";
import { defineConfig } from "tsdown";
import type { UserConfig } from "tsdown";

const bundle = (entry: Readonly<Record<string, string>>, format: "esm" | "cjs"): UserConfig => ({
  entry: { ...entry },
  format,
  platform: "node",
  target: "node24",
  outDir: "dist",
  dts: false,
  clean: false,
  define: {
    "process.env.REEVE_BUILD": JSON.stringify(VERSION),
    "process.env.REEVE_CONTRACT": JSON.stringify(CONTRACT),
  },
  deps: { neverBundle: ["electron"], alwaysBundle: [/^(?!electron$)/u], onlyBundle: false },
});

export default defineConfig([
  { ...bundle({ main: "src/main.ts" }, "esm"), clean: true },
  bundle({ server: "src/server.ts" }, "esm"),
  bundle({ cli: "../../packages/cli/src/main.ts" }, "esm"),
  bundle({ preload: "src/preload.ts" }, "cjs"),
]);
