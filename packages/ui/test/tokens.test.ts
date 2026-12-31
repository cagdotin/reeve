import { NodeServices } from "@effect/platform-node";
import { assert, layer } from "@effect/vitest";
import { Effect, FileSystem, Path } from "effect";
import { contrast } from "#contrast";

const readStyles = Effect.gen(function* readStyles() {
  const files = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  return yield* files.readFileString(
    yield* path.fromFileUrl(new URL("../src/styles.css", import.meta.url)),
  );
});

const AA_TEXT = 4.5;

const MOST_A_NEUTRAL_MAY_LEAN = 8;

const SURFACES = [
  "background",
  "card",
  "popover",
  "secondary",
  "muted",
  "accent",
  "band",
  "row-hover",
];

const channelsOf = (hex: string) =>
  [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));

const lean = (hex: string) => Math.max(...channelsOf(hex)) - Math.min(...channelsOf(hex));

const overPage = (value: string, page: string) => {
  const translucent = /^rgb\((?<ink>\d+) \k<ink> \k<ink> \/ (?<alpha>\d+)%\)$/u.exec(value)?.groups;

  if (translucent === undefined) {
    return value;
  }

  const alpha = Number(translucent.alpha) / 100;

  const mixed = channelsOf(page).map((under) =>
    Math.round(Number(translucent.ink) * alpha + under * (1 - alpha))
      .toString(16)
      .padStart(2, "0"),
  );

  return `#${mixed.join("")}`;
};

const tokensOf = (styles: string, selector: string) => {
  const block = styles.slice(styles.indexOf(`\n${selector} {`));
  const body = block.slice(0, block.indexOf("\n}"));
  const read = (name: string) => new RegExp(`--${name}: (?<value>[^;]+);`, "u").exec(body)?.groups;

  return (name: string) => {
    const value = read(name)?.value;

    assert.isDefined(value, name);

    return overPage(value ?? "", read("background")?.value ?? "");
  };
};

const THEMES = [
  ["Day", ":root"],
  ["Night", ".dark"],
] as const;

layer(NodeServices.layer)("each theme", (it) => {
  for (const [name, selector] of THEMES) {
    const themed = readStyles.pipe(Effect.map((styles) => tokensOf(styles, selector)));

    it.effect.each(SURFACES)(
      `${name} keeps %s neutral, so no brand color tints the app`,
      (surface) =>
        Effect.gen(function* neutral() {
          const token = yield* themed;

          assert.isAtMost(lean(token(surface)), MOST_A_NEUTRAL_MAY_LEAN);
        }),
    );

    it.effect.each([
      "foreground",
      "muted-foreground",
      "destructive-foreground",
      "warning-foreground",
    ])(`${name} keeps %s readable on every surface`, (text) =>
      Effect.gen(function* readable() {
        const token = yield* themed;

        for (const surface of SURFACES) {
          assert.isAtLeast(contrast(token(text), token(surface)), AA_TEXT, `${text} on ${surface}`);
        }
      }),
    );

    it.effect.each([
      ["success-foreground", "background"],
      ["info-foreground", "background"],
      ["primary-foreground", "primary"],
    ] as const)(`${name} keeps %s readable on %s`, ([text, under]) =>
      Effect.gen(function* readableOnOne() {
        const token = yield* themed;

        assert.isAtLeast(contrast(token(text), token(under)), AA_TEXT);
      }),
    );
  }
});
