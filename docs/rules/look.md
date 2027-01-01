# Look

The app's colors, type and shape, and its logo and icons. The themes live in
`packages/ui/src/styles.css`.

## A host may bring a theme

A host, an app that reeve runs inside, may give reeve its own theme. `styles.css` holds the default look.
A `ThemeConfig` (`packages/ui/src/theme.ts`) lays another over it, at the start and while the app runs. It
holds colors for each scheme, fonts, the steps of the type scale, radius, spacing, easing and shadows,
each a CSS value or a host's own `var(--…)`.

- The browser and the desktop app start with `DEFAULT_THEME`, which changes nothing.
- A host that gives a theme also chooses light or dark. So Settings hides that choice, and nothing is
  written to the saved one.
- The other sections on this page hold for the default. A host answers for the contrast of its own colors.
- A new token goes into `styles.css` and into `THEME_COLORS`.

A theme also says how things are built (`style`), by a few named choices whose first value is the default:

- `frame`: `card`, the rounded inset on the sidebar's color, or `flat`, edge to edge with hairlines between
  the sidebar, the bar and the page.
- `tabs`: `pill`, or `flat`, square tabs along the bar.
- `lists`: `boxes`, or `rows`, where a grid of cards becomes rows with hairlines.
- `figures`: `tabular`, or `plain` for a font whose tabular figures look like code.
- `shell`: `full`, or `quiet` for a host with its own Back and Forward. `quiet` has no arrows and no foot
  bar. Search, the toggle, help, docs, settings and the connection stand in the sidebar.

Where the choices are read:

- `frame`, `tabs`, `lists` and `figures` are attributes on the root. The rules that read them stand
  together at the end of `styles.css`, over `data-slot` names.
- `shell` moves controls, so `Frame`, `TopBar`, `Lead` and `Sidebar` read it from `Theme`.
- A page reads none of them. For a new piece, give it a `data-slot` and a rule at the end of `styles.css`.
- `icons` replaces the kit's drawings by name, as masks over `data-icon`. Pi's are Material Symbols, which
  `pnpm pi:icons` draws into `apps/pi/src/icons.gen.ts`.

Enforced by: `packages/ui/test/theme.test.ts` (every color of `styles.css` can be given, and no other)

## Day and Night are two themes, each from its own source

Never derive a value of one theme from the other, by inverting or otherwise. Day follows what its
controls assume (an input and an outline button share one white fill). Night follows Fey.

Day (`:root`) is a white page, and its neutrals carry no tint:

- Page, cards and popovers are white.
- Text and primary are `#262626`. Muted text is `#686868`.
- Secondary, muted and accent are black at 4%.
- Borders are black at 8%, and inputs are black at 10%.
- The focus ring is `#a1a1a1`.

Night (`.dark`) is Fey's: near black with a faint cool tint.

- Change a color only through the tokens, in both themes.
- A translucent fill cannot hide what scrolls under it, so a sticky header paints `bg-background`,
  never `bg-muted`.

Enforced by: `packages/ui/test/tokens.test.ts` (surfaces neutral, text readable on every
surface, composited over the page), `packages/e2e/test/page-looks*.e2e.ts` (the words on every page
read at 4.5:1, in both themes on a computer and in dark on a phone), `packages/e2e/test/theme.e2e.ts`

## Surfaces stay neutral; color only says something

Use color only where it means something. Green, red and amber mean money and state. Charts have their own
hues. Every other surface is a neutral, so a figure's color stands out.

- A card or panel is a hairline on the page, in Day and in Night (`--card` equals `--background`).
  A near-black panel with white bars is hard on the eyes.
- A large figure is not a warning. A ranking of spending draws in the lead series color, not red, because
  red on every bar says nothing. Red stays for overspending, dearer prices, and money out beside money
  in.
- Color app code through the tokens, not hex, `rgb()` or Tailwind palette classes (`text-red-500`).
  Settings' illustrations (`settings/components/objects.ts`) draw their own colors.

Enforced by: `packages/ui/test/tokens.test.ts` ("keeps %s neutral, so no brand color tints the app"),
`look/token-colors`

## The app is built from the kit's pieces

`packages/ui` owns every box, button, hover and type size, and the app picks one by name. Pieces drawn
by hand start to differ: Accounts once had rounded rows with bent hairlines beside the straight ones of
Categories.

- A box is `surfaceClass(look)`: `card`, `inset`, `placeholder` or `control`. A card has no
  shadow. What floats over the page has one. A field in a table is `cellClass` or `cellSelectClass`.
- On a computer a control is 32px tall, or 24px in a table row (`packages/e2e/test/page-checks.ts`).
- A button is `Button`. Anything else a person presses is `Pressable(h, look)`: `row`, `name`, `icon`,
  or `bare` for no look of its own.
- A list row is a straight hairline, `border-b last:border-b-0`, with no corners. The rows of a
  dashboard widget are `WidgetRow` (`dashboards/components/widget-rows.ts`).
- The pointer gets one of three answers: `hover:bg-row-hover` on a row or a card, `hover:bg-accent` on
  a control, `hover:underline` on a name.
- Type is set in the scale: `text-2xs` (11px), `text-xs`, `text-sm`, `text-md` (15px), `text-base`,
  `text-lg`, `text-xl` and up.
- When no piece fits, add a look to the kit, not classes to the app.

Enforced by: `look/shared-surfaces`, `look/shared-buttons`, `look/shared-hover`, `look/type-scale`
(`tools/oxlint/fence/oxlint-plugin-look.ts`), `tools/oxlint/test/look-rule.test.ts`

## Charts draw in the theme's colors

A chart takes its colors only from the theme's tokens.

- `--chart-1` to `--chart-8` are the series slots, in a fixed order stepped separately for each theme.
  `--chart-grid` and `--chart-axis` are the chart's own lines.
- The lead series is ink (the text color), then orange. Most charts draw only the first slot, so a
  brand green there would color the whole app.
- A series keeps its slot whatever else is shown.
- The chrome (surface, ink, ticks, money out) equals the theme's tokens.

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
