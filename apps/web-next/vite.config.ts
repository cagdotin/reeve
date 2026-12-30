// @effect-diagnostics nodeBuiltinImport:off -- Vite loads this config synchronously in Node before any app code runs, so it reads server.json with Node directly.
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import { Option, Schema } from "effect";
import { markdown } from "effect/ui/html/MarkdownVite";
import { defineConfig } from "vite";
import type { Plugin, ProxyOptions } from "vite";
import { BrandBlocks } from "./src/docs/brand/vocabulary.ts";
import { asDirectives } from "./src/docs/directives.ts";

const DEFAULT_SERVER = "http://127.0.0.1:4620";

const decodeServer = Schema.decodeUnknownOption(
  Schema.fromJsonString(Schema.Struct({ url: Schema.String })),
);

const home =
  process.env.REEVE_HOME ??
  path.join(process.env.XDG_CONFIG_HOME ?? path.join(homedir(), ".config"), "reeve");

const announced = () => {
  try {
    return decodeServer(readFileSync(path.join(home, "server.json"), "utf-8"));
  } catch {
    return Option.none();
  }
};

const target = () => {
  const port = process.env.REEVE_API_PORT;

  return port === undefined
    ? Option.match(announced(), { onNone: () => DEFAULT_SERVER, onSome: ({ url }) => url })
    : `http://127.0.0.1:${port}`;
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

const DOC_TITLE = "?doc-title";

const docTitles = (): Plugin => ({
  name: "reeve-doc-titles",
  enforce: "pre",
  load(id) {
    if (!id.endsWith(DOC_TITLE)) {
      return null;
    }

    const file = id.slice(0, -DOC_TITLE.length);
    const title = /^#\s+(?<title>.+)$/mu.exec(readFileSync(file, "utf-8"))?.groups?.title;

    return `export default ${JSON.stringify(title?.replaceAll(/[`*_]/gu, "") ?? path.basename(file))};`;
  },
});

const DOCUMENT = "?doc";

const compiler = markdown({ islands: BrandBlocks });

const documents = (): Plugin => ({
  name: "reeve-documents",
  enforce: "pre",
  load(id) {
    if (!id.endsWith(DOCUMENT)) {
      return null;
    }

    const file = id.slice(0, -DOCUMENT.length);

    this.addWatchFile(file);

    return compiler.transform(
      asDirectives(readFileSync(file, "utf-8")),
      file.replace(/\.mdx$/u, ".md"),
    );
  },
});

export default defineConfig({
  plugins: [docTitles(), documents(), tailwindcss()],
  build: { target: "es2024" },
  server: {
    port: 5621,
    strictPort: true,
    proxy: { "/api": proxy, "/mcp": proxy },
  },
});
