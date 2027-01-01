// @effect-diagnostics nodeBuiltinImport:off -- Vite loads this config in Node before any app code runs, and its types plugin copies one file.
import { copyFileSync } from "node:fs";
import path from "node:path";
import { defineConfig, mergeConfig } from "vite";
import type { Plugin } from "vite";
import { inStage } from "./pi/css-in-stage.ts";
import { kitInShadow } from "./pi/kit-in-shadow.ts";
import base from "./vite.config.ts";

const types = (): Plugin => {
  const out = { dir: "" };
  return {
    name: "reeve-pi-types",
    configResolved(config) {
      out.dir = path.resolve(config.root, config.build.outDir);
    },
    writeBundle() {
      copyFileSync(
        path.join(import.meta.dirname, "src/pi/reeve.d.ts"),
        path.join(out.dir, "reeve.d.ts"),
      );
    },
  };
};

export default mergeConfig(
  base,
  defineConfig({
    base: "./",
    publicDir: false,
    resolve: { alias: { mermaid: path.join(import.meta.dirname, "pi/no-diagrams.ts") } },
    plugins: [kitInShadow(), inStage(), types()],
    build: {
      outDir: "dist-pi",
      emptyOutDir: true,
      assetsInlineLimit: 0,
      modulePreload: false,
      rolldownOptions: {
        input: { reeve: path.join(import.meta.dirname, "src/pi/mount.ts") },
        preserveEntrySignatures: "strict",
        output: {
          entryFileNames: "[name].js",
          chunkFileNames: "chunks/[name]-[hash].js",
          assetFileNames: "assets/[name]-[hash][extname]",
        },
      },
    },
  }),
);
