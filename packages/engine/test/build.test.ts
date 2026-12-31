import { Effect, FileSystem, Path } from "effect";
import { beforeEach, describe, expect, it } from "@effect/vitest";
import { buildOf, contractOf, VERSION } from "../src/build.ts";
import { platform } from "./helpers.ts";

const PACKAGES = ["contract", "engine", "client", "mcp", "server", "cli"];

let first: string;

let second: string;

let changeInSecond: (file: string, content: string) => Effect.Effect<void>;

beforeEach(() =>
  Effect.gen(function* twoCheckouts() {
    const files = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const checkout = Effect.gen(function* checkout() {
      const folder = yield* files.makeTempDirectoryScoped({ prefix: "reeve-build-" });
      for (const name of PACKAGES) {
        yield* files.makeDirectory(path.join(folder, name, "src", "deep"), { recursive: true });
        yield* files.writeFileString(path.join(folder, name, "package.json"), "{}");
        yield* files.writeFileString(path.join(folder, name, "src", "deep", "a.ts"), name);
      }
      return folder;
    });
    first = yield* checkout;
    second = yield* checkout;
    changeInSecond = (file, content) =>
      files.writeFileString(path.join(second, file), content).pipe(Effect.orDie);
  }).pipe(Effect.provide(platform), Effect.orDie),
);

describe("the build id", () => {
  it("is the same for the same sources, wherever they are", () => {
    expect(buildOf(first)).toBe(buildOf(second));
  });

  it.effect.each(["engine/src/deep/a.ts", "cli/src/new.ts", "contract/package.json"])(
    "differs once %s does",
    (file) =>
      Effect.gen(function* differs() {
        yield* changeInSecond(file, "changed");
        expect(buildOf(first)).not.toBe(buildOf(second));
      }),
  );

  it.effect.each([
    { file: "engine/src/deep/a.ts", differs: false },
    { file: "client/src/new.ts", differs: false },
    { file: "contract/src/deep/a.ts", differs: true },
    { file: "contract/package.json", differs: true },
  ])("of the contract differs after a change of $file: $differs", ({ file, differs }) =>
    Effect.gen(function* differsWithTheContract() {
      yield* changeInSecond(file, "changed");
      expect(contractOf(first) !== contractOf(second)).toBe(differs);
    }),
  );

  it("names this build", () => {
    expect(VERSION).toMatch(/^\d+\.\d+\.\d+\+[0-9a-f]{12}$/u);
  });
});
