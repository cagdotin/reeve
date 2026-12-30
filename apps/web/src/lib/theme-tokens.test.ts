import { NodeServices } from "@effect/platform-node";
import { describe, expect, it } from "@effect/vitest";
import { Effect, FileSystem, Path } from "effect";
import { CHART_CHROME, CHART_SERIES } from "../components/reports/chart-colors.ts";
import { contrast } from "./contrast.ts";
import { present } from "./present.ts";

const stylesheet = Effect.gen(function* readStylesheet() {
  const fs = yield* FileSystem.FileSystem;

  const path = yield* Path.Path;

  const file = yield* path.fromFileUrl(
    new URL("../../../../packages/ui/src/styles.css", import.meta.url),
  );

  return yield* fs.readFileString(file);
});

const overPage = (value: string, page: string) => {
  const translucent = /^rgb\((?<red>\d+) (?<green>\d+) (?<blue>\d+) \/ (?<alpha>\d+)%\)$/u.exec(
    value,
  )?.groups;

  if (translucent === undefined) {
    return value;
  }

  const alpha = Number(translucent.alpha) / 100;

  const channel = (name: "red" | "green" | "blue", at: number) => {
    const under = Number.parseInt(page.slice(1 + at * 2, 3 + at * 2), 16);
    const mixed = Math.round(Number(translucent[name]) * alpha + under * (1 - alpha));

    return mixed.toString(16).padStart(2, "0");
  };

  return `#${channel("red", 0)}${channel("green", 1)}${channel("blue", 2)}`;
};

const tokensOf = (css: string, selector: string) => {
  const block = css.slice(css.indexOf(`\n${selector} {`));
  const body = block.slice(0, block.indexOf("\n}"));

  const raw = new Map(
    [...body.matchAll(/--(?<name>[a-z\d-]+): (?<value>[^;]+);/gu)].map((match) => [
      present(match.groups?.name),
      present(match.groups?.value),
    ]),
  );

  const direct = (name: string) => {
    const value = present(raw.get(name));

    return value.startsWith("var(--") ? present(raw.get(value.slice(6, -1))) : value;
  };

  return (name: string) => overPage(direct(name), direct("background"));
};

const THEMES = [
  ["Day", ":root", CHART_CHROME.light, CHART_SERIES.light],
  ["Night", ".dark", CHART_CHROME.dark, CHART_SERIES.dark],
] as const;

const themeTokens = (selector: string) =>
  stylesheet.pipe(
    Effect.map((css) => tokensOf(css, selector)),
    Effect.provide(NodeServices.layer),
  );

const SURFACES = [
  "background",
  "chrome",
  "card",
  "well",
  "popover",
  "secondary",
  "muted",
  "accent",
  "band",
  "row-hover",
];

const AA_TEXT = 4.5;

const MOST_A_NEUTRAL_MAY_LEAN = 8;

const lean = (hex: string) => {
  const channels = [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));

  return Math.max(...channels) - Math.min(...channels);
};

describe.each(THEMES)("the %s theme", (_name, selector, chart, series) => {
  it.effect.each(SURFACES)("keeps %s neutral, so no brand color tints the app", (surface) =>
    Effect.gen(function* surfaceStaysNeutral() {
      const token = yield* themeTokens(selector);

      expect(lean(token(surface))).toBeLessThanOrEqual(MOST_A_NEUTRAL_MAY_LEAN);
    }),
  );

  it.effect.each([
    "foreground",
    "muted-foreground",
    "destructive-foreground",
    "warning-foreground",
  ])("keeps %s readable on every surface", (text) =>
    Effect.gen(function* textReadsOnEverySurface() {
      const token = yield* themeTokens(selector);

      for (const surface of SURFACES) {
        expect(
          contrast(token(text), token(surface)),
          `${text} on ${surface}`,
        ).toBeGreaterThanOrEqual(AA_TEXT);
      }
    }),
  );

  it.effect.each(["success-foreground", "info-foreground"])(
    "keeps %s readable on the page",
    (text) =>
      Effect.gen(function* textReadsOnPage() {
        const token = yield* themeTokens(selector);

        expect(contrast(token(text), token("background"))).toBeGreaterThanOrEqual(AA_TEXT);
      }),
  );

  it.effect("keeps the primary button's label readable", () =>
    Effect.gen(function* primaryLabelReads() {
      const token = yield* themeTokens(selector);

      expect(contrast(token("primary-foreground"), token("primary"))).toBeGreaterThanOrEqual(
        AA_TEXT,
      );
    }),
  );

  it.effect("draws charts in the theme's own colors", () =>
    Effect.gen(function* chartsUseThemeColors() {
      const token = yield* themeTokens(selector);

      expect(chart.surface).toBe(token("background"));
      expect(chart.ink).toBe(token("foreground"));
      expect(chart.tick).toBe(token("muted-foreground"));
      expect(chart.out).toBe(token("destructive"));
      expect(chart.grid).toBe(token("chart-grid"));
      expect(chart.axis).toBe(token("chart-axis"));
      expect(series.map((_, slot) => token(`chart-${slot + 1}`))).toStrictEqual([...series]);
    }),
  );
});
