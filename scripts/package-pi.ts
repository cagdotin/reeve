import { NodeRuntime, NodeServices } from "@effect/platform-node";
import { Config, Console, Effect, FileSystem, Option, Path, Schema } from "effect";
import { Hex } from "effect/encoding";
import { catalog, inOneBook, jsonCodecOf } from "../packages/contract/src/catalog.ts";
import type { Operation } from "../packages/contract/src/catalog.ts";
import { CONTRACT } from "../packages/engine/src/build.ts";
import { runCommand } from "./run-command.ts";

class PackagePiFailed extends Schema.TaggedError<PackagePiFailed>()("PackagePiFailed", {
  step: Schema.String,
  output: Schema.String,
}) {
  override get message(): string {
    return `package:pi: ${this.step} failed:\n${this.output}`;
  }
}

const root = `${import.meta.dirname}/..`;

const ENTRY = `import { mountReeve } from "./reeve.js";
window.caginReevePages ??= new Map();
window.caginReevePages.set(import.meta.url, mountReeve);
`;

const RELEASE_MANIFEST = {
  name: "cagin-reeve",
  version: "0.1.0",
  private: true,
  type: "module",
  keywords: ["pi-roam-plugin"],
  peerDependencies: { "@earendil-works/pi-roam": "^1.12.0" },
};

const pnpm = Effect.fn("PackagePi.pnpm")(function* pnpm(...args: string[]) {
  const { status, stdout, stderr } = yield* runCommand("pnpm", args, { cwd: root });
  return yield* status === 0
    ? Effect.void
    : new PackagePiFailed({ step: `pnpm ${args.join(" ")}`, output: `${stdout}${stderr}` });
});

const sha256 = Effect.fnUntraced(function* sha256(bytes: Uint8Array) {
  const digest = yield* Effect.promise(() =>
    crypto.subtle.digest("SHA-256", new Uint8Array(bytes)),
  );
  return Hex.encode(new Uint8Array(digest)).slice(0, 16);
});

const buildOf = Effect.fn("PackagePi.buildOf")(function* buildOf(folder: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const names = (yield* fs.readDirectory(folder, { recursive: true })).toSorted();
  const hashes = yield* Effect.all(
    names.map((name) =>
      Effect.gen(function* hashOfFile() {
        const file = path.join(folder, name);
        const { type } = yield* fs.stat(file);
        return type === "File" ? `${name} ${yield* sha256(yield* fs.readFile(file))}` : name;
      }),
    ),
  );
  return yield* sha256(
    new TextEncoder().encode([...hashes, JSON.stringify(operations)].join("\n")),
  );
});

const operations = Object.entries(catalog).map(
  ([name, operation]: readonly [string, Operation]) => ({
    name,
    description: operation.description,
    method: operation.http.method,
    path: operation.http.path,
    readonly: operation.readonly,
    destructive: operation.destructive === true,
    inBook: inOneBook(operation),
    input: Schema.toJsonSchemaDocument(jsonCodecOf(operation.input)),
  }),
);

const packagePi = Effect.gen(function* packagePi() {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const app = path.join(root, "apps/pi");
  const release = yield* Config.String("REEVE_PI_RELEASE_DIR").pipe(
    Config.withDefault(path.join(app, "release")),
  );
  const builtWeb = yield* Config.option(Config.String("REEVE_PI_WEB_DIR"));
  const builtSite = yield* Config.option(Config.String("REEVE_PI_SITE_DIR"));
  yield* Effect.all(
    [
      Option.isNone(builtWeb) ? pnpm("--filter", "@reeve/web", "build:pi") : Effect.void,
      Option.isNone(builtSite) ? pnpm("--filter", "@reeve/web", "build") : Effect.void,
    ],
    { concurrency: "unbounded" },
  );
  yield* fs.remove(release, { recursive: true, force: true });
  yield* pnpm("--filter", "@reeve/pi", "build", "--out-dir", path.join(release, "reeve"));

  const sources = yield* fs.readDirectory(path.join(app, "src"));
  yield* Effect.forEach(
    sources.filter((name) => !name.includes(".test.")),
    (name) => fs.copyFile(path.join(app, "src", name), path.join(release, name)),
  );
  yield* fs.copyFile(path.join(app, "README.md"), path.join(release, "README.md"));
  const pageTypes = yield* Effect.forEach(
    ["apps/web/src/pi/reeve.d.ts", "apps/pi/src/reeve-page.d.ts"],
    (file) => fs.readFileString(path.join(root, file)),
  );
  if (pageTypes[0] !== pageTypes[1]) {
    return yield* new PackagePiFailed({
      step: "comparing the page's types",
      output: "apps/pi/src/reeve-page.d.ts is not apps/web/src/pi/reeve.d.ts: copy it over.",
    });
  }
  const web = path.join(release, "reeve/web");
  yield* fs.copy(
    Option.getOrElse(builtWeb, () => path.join(root, "apps/web/dist-pi")),
    web,
  );
  yield* fs.copy(
    Option.getOrElse(builtSite, () => path.join(root, "apps/web/dist")),
    path.join(release, "reeve/site"),
  );
  yield* fs.writeFileString(path.join(web, "pi-entry.js"), ENTRY);

  const page = yield* fs.readFile(path.join(web, "reeve.js"));
  const shownPage = yield* sha256(page);
  const build = yield* buildOf(path.join(release, "reeve"));
  yield* fs.writeFileString(
    path.join(release, "build.ts"),
    `export const BUILD = ${JSON.stringify(build)};\n`,
  );
  yield* fs.writeFileString(
    path.join(release, "reeve/operations.json"),
    JSON.stringify({ contract: CONTRACT, build, web: shownPage, operations }),
  );
  yield* fs.writeFileString(path.join(release, "package.json"), JSON.stringify(RELEASE_MANIFEST));
  return yield* Console.log(`${release}: ${operations.length} operations, build ${build}`);
});

NodeRuntime.runMain(packagePi.pipe(Effect.provide(NodeServices.layer)));
