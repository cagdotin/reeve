// @effect-diagnostics nodeBuiltinImport:off -- Vite loads this config synchronously in Node before any app code runs, so it resolves paths and reads server.json with Node directly.
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath, URL } from "node:url";
import mdx from "@mdx-js/rollup";
import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import react from "@vitejs/plugin-react";
import remarkGfm from "remark-gfm";
import { defineConfig } from "vite";
import type { Plugin, ProxyOptions } from "vite";

const home =
  process.env.REEVE_HOME ??
  path.join(process.env.XDG_CONFIG_HOME ?? path.join(homedir(), ".config"), "reeve");

const target = () => {
  const port = process.env.REEVE_API_PORT;

  if (port !== undefined) {
    return `http://127.0.0.1:${port}`;
  }

  try {
    // SAFETY: server.json is written by the Reeve server with a string url, and a missing or unreadable file falls to the catch below.
    return (JSON.parse(readFileSync(path.join(home, "server.json"), "utf-8")) as { url: string })
      .url;
  } catch {
    return "http://127.0.0.1:4620";
  }
};

const proxy: ProxyOptions = {
  get target() {
    return target();
  },
  configure: (server) => {
    server.on("proxyRes", (res, _req, out) => {
      if (!String(res.headers["content-type"]).startsWith("text/event-stream")) {
        return;
      }

      res.once("close", () => {
        if (!out.writableEnded) {
          out.destroy();
        }
      });
    });
  },
};

const docsMdx = (): Plugin => {
  // SAFETY: @mdx-js/rollup returns a Rollup plugin, and Vite runs Rollup plugin hooks unchanged.
  const plugin = mdx({
    include: /\.mdx$/u,
    mdExtensions: [],
    remarkPlugins: [remarkGfm],
  }) as Plugin;

  // SAFETY: @mdx-js/rollup defines transform as a plain function of the code and the module id.
  const compile = plugin.transform as (code: string, id: string) => unknown;

  return {
    ...plugin,
    enforce: "pre",
    transform(code, id) {
      // SAFETY: Vite passes whatever the MDX transform returns straight to Rollup, so its result type does not matter here.
      return id.includes("?raw") ? undefined : (compile.call(this, code, id) as undefined);
    },
  };
};

export default defineConfig({
  plugins: [
    docsMdx(),
    tanstackRouter({ target: "react", autoCodeSplitting: true }),
    react({ include: /\.(?:mdx|[jt]sx?)$/u }),
    tailwindcss(),
  ],
  resolve: {
    alias: { "@": fileURLToPath(new URL("src", import.meta.url)) },
    dedupe: ["react"],
  },
  server: {
    port: 5620,
    strictPort: true,
    proxy: {
      "/api": proxy,
      "/mcp": proxy,
    },
  },
});
