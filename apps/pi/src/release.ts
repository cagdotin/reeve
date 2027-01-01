// @effect-diagnostics asyncFunction:off nodeBuiltinImport:off -- Pi's members and hooks are promises, and Pi runs this facet in Node.
import type { HttpResponse } from "@earendil-works/pi-roam/v1/server";
import { pluginFile } from "@earendil-works/chord/plugins";
import { readdirSync, readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { Catalog } from "./operations.ts";
import { parsed } from "./parsed.ts";
import { reevePlugin } from "./plugin.ts";

const WEB = "reeve/web";

const TYPES = new Map([
  [".css", "text/css"],
  [".js", "text/javascript"],
  [".svg", "image/svg+xml"],
  [".woff2", "font/woff2"],
]);

export const readCatalog = (): Catalog => {
  const catalog = parsed(Catalog, readFileSync(pluginFile("reeve/operations.json"), "utf-8"));
  if (catalog === undefined) {
    throw new Error("cagin.reeve: reeve/operations.json is damaged; run pnpm package:pi again");
  }
  return catalog;
};

export const WEB_PATH = reevePlugin.route("web");

export const webScript = ({ web }: Catalog) => `${WEB_PATH}/${web}/pi-entry.js`;

const MISSING: HttpResponse = { kind: "error", status: 404 };

const FOREVER = { "Cache-Control": "public, max-age=31536000, immutable" };

export const webFile = (catalog: Catalog) => {
  const shipped = new Set(readdirSync(pluginFile(WEB), { recursive: true, encoding: "utf-8" }));
  return async (asked: string): Promise<HttpResponse> => {
    const [build, ...rest] = asked.split("/");
    const name = rest.join("/");
    const mime = TYPES.get(path.extname(name));
    if (build !== catalog.web || mime === undefined || !shipped.has(name)) {
      return MISSING;
    }
    const content = await readFile(path.join(pluginFile(WEB), name));
    return {
      kind: "bytes",
      mime,
      size: content.length,
      // oxlint-disable-next-line require-await -- a member or hook of Pi answers with a promise, and this one has it at once.
      read: async (offset, length) => content.subarray(offset, offset + length),
      headers: FOREVER,
    };
  };
};
