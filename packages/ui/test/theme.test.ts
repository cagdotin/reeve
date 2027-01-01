import { NodeServices } from "@effect/platform-node";
import { assert, layer } from "@effect/vitest";
import { Effect, FileSystem, Path } from "effect";
import { THEME_COLORS } from "#theme";

const NOT_COLORS =
  /^(?:radius|easing|face-|size-|control-shadow|popup-shadow|sidebar-|bar-|window-)/u;

const colorsIn = (styles: string, selector: string) => {
  const block = styles.slice(styles.indexOf(`\n${selector} {`));
  const body = block.slice(0, block.indexOf("\n}"));
  return [...body.matchAll(/^ {2}--(?<name>[a-z0-9-]+):/gmu)].flatMap(({ groups }) =>
    groups?.name === undefined || NOT_COLORS.test(groups.name) ? [] : [groups.name],
  );
};

layer(NodeServices.layer)("a host's theme", (it) => {
  it.effect.each([":root", ".dark"])("can give every color of %s, and no other", (selector) =>
    Effect.gen(function* everyColor() {
      const files = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const styles = yield* files.readFileString(
        yield* path.fromFileUrl(new URL("../src/styles.css", import.meta.url)),
      );
      assert.sameMembers([...THEME_COLORS], colorsIn(styles, selector));
    }),
  );
});
