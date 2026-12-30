# Moving the web app to Effect UI

Every page a person can open is ported, and the whole browser suite passes against `apps/web-next`. The
hidden Purchases pages are being merged; then comes [the end](#the-end).

The web app is being rewritten from React to Effect UI (`effect/ui`), so reeve is one Effect program
from the ledger to the screen. This page says how, while it lasts. Delete it with the last React code.

## Where things are

| Path                                        | What                                                              |
| ------------------------------------------- | ----------------------------------------------------------------- |
| `apps/web-next`, `packages/ui-next`         | The Effect UI app and its styled kit, under the whole fence       |
| `apps/web`, `packages/ui`                   | The React code. It ships until the new app matches it             |
| `oxlint.react.config.ts`                    | The rules reeve had before the fence, for the React folders only  |
| `reactFolders` in `oxlint.config.ts`        | The folders the fence skips                                       |
| `exemptUntilReactIsGone` in the canary test | The two React `tsconfig.json` files that turn Effect's checks off |

The React code only gets fixes a person needs now. New work goes into the new app.

## What the new app keeps

- **What people see and do.** Same pages, addresses, words, roles, accessible names, keys and saved
  browser preferences. The rules in `docs/rules/` hold for both apps, `shell.md`,
  `panes-and-alerts.md` and `look.md` above all.
- **The look.** Tailwind and the tokens in `packages/ui/src/styles.css` stay, so class lists carry over.
- **The proof.** The browser tests are the measure of parity. The same suite runs against either build:
  `REEVE_E2E_WEB_DIR=<repo>/apps/web-next/dist pnpm test:e2e <files>`. A test changes only where it
  leans on React or a React library's own markup, never on what a person sees.

**React leaves completely.** Every screen is rewritten, whether people can reach it today or not:

- Purchases (receipts, products, item spending) is ported like any other page and stays hidden behind
  `FEATURES.purchases`. Its browser tests run against a build with the flag on, since they are skipped
  while it is off.
- Libraries that need React go with it: TanStack Router and Query, recharts, motion, dnd-kit,
  react-markdown, Base UI, lucide-react and `@xstate/react`. So do React Doctor and the `devl` skill, a
  catalogue of React components.

## How the new app is built

octodo (`~/code/octodo/apps/web`) is the reference for structure, and the guides in
`node_modules/effect/ai-docs/src/90_ui/` for the framework.

- **Components** are Model, Messages, `update` and `view`. All state lives in Models or a provider;
  effects run only as Commands, Queries, Subscriptions and mounts. No React, no state store, no `async`.
- **Slices.** `src/<slice>/` has `services/`, `queries/` and `components/`; plain rules sit beside
  them with their tests. Import across slices with `#`. Shared pieces without data are in
  `src/components/`; styled wrappers around `effect/ui/kit` are in `packages/ui-next`.
- **Data.** One `HttpApiClient` over the contract's `Api`. A read is a `UiHttpApi.QueryService`, a
  write a `UiHttpApi.CommandService`. The change feed is a Subscription that refreshes a book's
  queries, so a change from the CLI or an agent shows by itself. Components never fetch.
- **Rules** both sides run come from `@reeve/contract/rules`. Money, dates and budget arithmetic are
  never rewritten in the app.
- **Tests.** Story for `update`, Scene for a view, Play where the kit or data is involved, properties
  for rules. The browser suite keeps what needs a real browser: layout, scrolling, focus, dragging.

- **Documents.** `vite.config.ts` compiles every file under `docs/` at build time with Effect UI's own
  Markdown plugin, so no parser ships. The brand page's blocks (`<BrandHero />` on a line of its own)
  are read as its `::BrandHero` islands: `src/docs/brand/vocabulary.ts` names them, and an unknown one
  fails the build.
- **The page's `<head>`** comes from `App.ts`. Effect UI skips the `head` of a component that is only
  provided, such as `Theme`.

## The end

1. Every browser test passes against `apps/web-next`, the Purchases ones on a build with the flag on.
2. `apps/web-next` and `packages/ui-next` take the names `apps/web` and `packages/ui`.
3. `docs/brand/README.mdx` becomes `README.md` with `::Name` blocks, and `pnpm brand:generate` writes
   the kit's zip and the icons into the new app's `public/`, which holds copies until then.
4. The React folders, their dependencies, React Doctor, `oxlint.react.config.ts`, `lint:react`,
   `typecheck:react`, `reactFolders`, `exemptUntilReactIsGone` and this page are deleted together.
5. No manifest, lockfile entry, import or `.tsx` file names React, and a check in `pnpm check:rules`
   keeps it that way.
6. `docs/architecture.md`, `docs/rules/` and `AGENTS.md` describe the new app.
