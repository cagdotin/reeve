// @effect-diagnostics nodeBuiltinImport:off -- The build names itself once, synchronously, before anything runs.
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import nodePath from "node:path";
import packageJson from "../package.json" with { type: "json" };

const PACKAGES = ["contract", "engine", "client", "mcp", "server", "cli"];

const sourcesOf = (folder: string): string[] => [
  "package.json",
  ...readdirSync(nodePath.join(folder, "src"), { recursive: true, withFileTypes: true })
    .flatMap((entry) =>
      entry.isFile() && entry.name.endsWith(".ts")
        ? [nodePath.relative(folder, nodePath.join(entry.parentPath, entry.name))]
        : [],
    )
    .toSorted(),
];

export const buildOf = (packages: string): string => {
  const hash = createHash("sha256");
  for (const name of PACKAGES) {
    const folder = nodePath.join(packages, name);
    for (const source of sourcesOf(folder)) {
      const content = readFileSync(nodePath.join(folder, source));
      hash.update(`${name}/${source}\0${content.length}\0`).update(content);
    }
  }
  return `${packageJson.version}+${hash.digest("hex").slice(0, 12)}`;
};

export const VERSION: string =
  process.env.REEVE_BUILD ?? buildOf(nodePath.join(import.meta.dirname, "../.."));
