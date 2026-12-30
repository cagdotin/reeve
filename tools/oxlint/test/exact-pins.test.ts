// @effect-diagnostics nodeBuiltinImport:off -- This test reads the workspace manifests from disk.
import { globSync, readFileSync } from "node:fs";
import path from "node:path";

import { Schema } from "effect";
import { describe, expect, it } from "vitest";

const repoRoot = path.resolve(import.meta.dirname, "../../..");

const Manifest = Schema.Struct({
  dependencies: Schema.optional(Schema.Record(Schema.String, Schema.String)),
  devDependencies: Schema.optional(Schema.Record(Schema.String, Schema.String)),
  optionalDependencies: Schema.optional(Schema.Record(Schema.String, Schema.String)),
  peerDependencies: Schema.optional(Schema.Record(Schema.String, Schema.String)),
});

const decodeManifest = Schema.decodeUnknownSync(Schema.fromJsonString(Manifest));

const exactVersion = /^\d+\.\d+\.\d+(?:-[\w.]+)?$/u;

const localProtocol = /^(?:workspace|link|file):/u;

const manifests = globSync(["package.json", "apps/*/package.json", "packages/*/package.json"], {
  cwd: repoRoot,
});

const rangedPins = (manifestPath: string) => {
  const manifest = decodeManifest(readFileSync(path.join(repoRoot, manifestPath), "utf-8"));

  const sections = [manifest.dependencies, manifest.devDependencies, manifest.optionalDependencies];

  return sections
    .flatMap((section) => Object.entries(section ?? {}))
    .flatMap(([name, version]) =>
      localProtocol.test(version) || exactVersion.test(version)
        ? []
        : [
            `\`${name}@${version}\` in \`${manifestPath}\` is a range, not an exact pin. A range lets an install pick a version nobody reviewed. Fix: pin \`${name}\` to the version \`pnpm-lock.yaml\` resolves.`,
          ],
    );
};

describe("exact pins", () => {
  it("finds the workspace manifests", () => {
    expect(manifests.length, "root, apps and packages manifests").toBeGreaterThan(1);
  });

  it.each(manifests)("%s pins every dependency exactly", (manifestPath) => {
    expect(rangedPins(manifestPath), "ranged dependency versions").toStrictEqual([]);
  });
});
