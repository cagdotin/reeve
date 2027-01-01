import { CONTRACT, VERSION } from "@reeve/engine";
import { defineConfig } from "tsdown";

export default defineConfig({
  entry: { server: "../desktop/src/server.ts", supervisor: "bundle/supervisor.ts" },
  format: "esm",
  platform: "node",
  target: "node24",
  outDir: "release/reeve",
  dts: false,
  clean: false,
  define: {
    "process.env.REEVE_BUILD": JSON.stringify(VERSION),
    "process.env.REEVE_CONTRACT": JSON.stringify(CONTRACT),
  },
  deps: { alwaysBundle: [/./u], onlyBundle: false },
});
