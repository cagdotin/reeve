import { NodeServices } from "@effect/platform-node";
import { assert, layer } from "@effect/vitest";
import { Effect, FileSystem, Path } from "effect";
import { DATA_COLORS } from "#charts/palette";

const readStyles = Effect.gen(function* readStyles() {
  const files = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const file = yield* path.fromFileUrl(new URL("../../ui/src/styles.css", import.meta.url));

  return yield* files.readFileString(file);
});

const huesIn = (styles: string, scope: string) => {
  const block = styles.slice(styles.indexOf(`\n${scope} {`));
  const rules = block.slice(0, block.indexOf("\n}"));

  return [...rules.matchAll(/--chart-\d: (?<hue>#[\da-f]{6});/gu)].map(({ groups }) => groups?.hue);
};

layer(NodeServices.layer)("the chart colors the brand page shows", (it) => {
  it.effect("are the ones the charts draw with, in both themes", () =>
    Effect.gen(function* matches() {
      const styles = yield* readStyles;

      assert.deepStrictEqual(
        DATA_COLORS.map(({ hues }) => hues),
        [huesIn(styles, ":root"), huesIn(styles, ".dark")],
      );
    }),
  );
});
