# Look

The app's colors, type and shape, and its logo and icons. The themes live in
`packages/ui/src/styles.css`.

## Day and Night are two themes, each from its own source

Day (`:root`) is a white page: page, cards and popovers white, text and
primary `#262626`, secondary, muted and accent black at 4%, borders black at 8%, inputs black at 10%,
muted text `#686868`, the focus ring `#a1a1a1`. Its neutrals carry no tint. Night (`.dark`) is
Fey's: near black with a faint cool tint.

- Never derive a value of one theme from the other, by inverting or otherwise. Day follows what its controls assume (an input and an outline button share one white fill); Night follows Fey.
- Change a color only through the tokens, in both themes.
- A translucent fill cannot hide what scrolls under it, so a sticky header paints `bg-background`,
  never `bg-muted`.

Enforced by: `packages/ui/test/tokens.test.ts` (surfaces neutral, text readable on every
surface, composited over the page), `packages/e2e/test/page-looks.e2e.ts` (every word on every page
reads at 4.5:1 in both themes), `packages/e2e/test/theme.e2e.ts`

## Surfaces stay neutral; color only says something

Green, red and amber mean money and state. Charts have their own hues. Every other surface is a
neutral, so a figure's color stands out.

- A card or panel is a hairline on the page, in Day and in Night (`--card` equals `--background`).
  A near-black panel with white bars is hard on the eyes.
- Magnitude is not alarm: a ranking of spending draws in the lead series color, not red, because
  every bar red says nothing. Red stays for overspending, dearer prices and money out beside money
  in.
- Color app code through the tokens, not hex, `rgb()` or Tailwind palette classes (`text-red-500`).
  Settings' illustrations (`settings/components/objects.ts`) draw their own colors.

Enforced by: `packages/ui/test/tokens.test.ts` ("keeps %s neutral, so no brand color tints the app")

## Charts draw in the theme's colors

The `--chart-1` to `--chart-8` tokens are the series slots, in a fixed order stepped separately for
each theme, and `--chart-grid` and `--chart-axis` the chart's own lines. The lead series is ink (the text color), then
orange; a series keeps its slot whatever else is shown. Most charts draw only the first slot, so a
brand green there would color the whole app. The chrome (surface, ink, ticks, money out) equals the
theme's tokens.

Enforced by: `packages/ui/test/tokens.test.ts` ("has a color for every chart series, none twice")

## Geist sets the type

Geist sets words and figures, from `@fontsource-variable/geist`; Geist Mono sets code, from
`@fontsource-variable/geist-mono`. Fontsource names the family `Geist Variable`, which is what
`--font-sans` and `--font-heading` load. Money uses `tabular-nums`, so columns align.

Enforced by: `packages/e2e/test/theme.e2e.ts` ("the page has its neutral surface and is set in
Geist")

## The radius is .5rem, and a control may be a pill

`--radius` is `.5rem` in Day and in Night (rounder looked soft), and the
`--radius-*` steps derive from it. A control may be a pill; the tabs keep the kit's corners.

## The logo's colors stay out of the app

The icons and the logo are Forest (`#0B3A2E`) and Parchment (`#F6F4EB`). Inside the app the mark
(`AppMark` in `apps/web/src/shell/components/AppMark.ts`) takes the theme's text color, and no token
carries either color. A whole window in that green tired the eye and left positive amounts
nothing to stand out against.

Enforced by: `packages/ui/test/tokens.test.ts` (surfaces neutral)

## Every logo and icon comes from one set of vectors

`pnpm brand:generate` (`scripts/generate-brand.ts`) draws the README's logo (`docs/logo-*.svg`), the
app's mark (`mark.svg` beside `AppMark.ts`), the web icons in `apps/web/public/` and the desktop icons in
`apps/desktop/build/`. Never edit those files by hand; change the generator.

- There is one mark at every size, with no heavier version for small sizes: its light lines are
  the logo, so they stay light down to 16px.
- The name is Nunito Bold, and only there. It is an outline in `scripts/brand-outlines.json`, so the
  logo needs no font installed and the app ships none for it.
- The same browser always draws the same bytes: each icon is drawn whole on a canvas. A screenshot of a
  page is not repeatable, because the browser paints it in tiles whose edges differ by a few pixels from
  run to run. A newer browser may still change an edge.
