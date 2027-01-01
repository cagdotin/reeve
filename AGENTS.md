# Agent instructions

reeve is a local-first personal budgeting app: a drop-in replacement for
[Actual Budget](https://github.com/actualbudget/actual) built on a double-entry ledger, running on
one computer.

**Before you change anything, open [RULES.md](RULES.md)** and read the rules file for what you are
about to do. Rules a machine can check are enforced by lint, `pnpm check:rules` and the tests: when
one fails, its message says what to do.

Tasks live in octodo (workspace `REE`): `octo ls` for the board, `octo show REE-n` for a task.
Move a task to `done` when its work lands. Agents: `/based` (`.agents/skills/based/`) routes a task
to a playbook and the other skills in `.agents/skills/`.

## Fence (cheating is uncomfortable)

The checks, lint rules, tests and hooks are the fence, and the fence wins over prose. If a hook
fails, fix the failure: never pass `--no-verify` or bypass a hook another way (the agent hooks
block it). Run `pnpm check:push` before calling a change ready. Loosening the fence needs the
owner's sign-off. [Fence rules](docs/rules/fence.md) has what runs and the standard.

## Do not wait without need

- Do not start a GitHub run (`gh workflow run`, `gh run rerun`) or wait for one (`gh run watch`, a loop
  over `gh run view`) unless the owner asks. The checks on this machine decide whether a change is ready.
- Start an agent that needs another's commit after that commit lands. Never have one poll `git log` for
  it: a refused commit leaves it waiting.
- Give independent tasks a worktree each instead of a queue in one checkout, and keep to two or three
  agents writing code at once: more slow each other down until tests time out.

## Your real budget is not a test fixture

The `reeve` MCP tools, and `bin/reeve` without `REEVE_HOME`, act on the user's money in
`~/.config/reeve`. Verify against a scratch home: `REEVE_HOME=$(mktemp -d) bin/reeve ...`. Every
Vitest run already gets a scratch `REEVE_HOME`.

## Toolchain

- Node 26, pnpm 12 (`mise run setup`). Node runs the TypeScript sources directly.
- `pnpm dev`: Vite on 5620 plus Electron, which attaches to the server `server.json` names or
  spawns one (127.0.0.1:4620). `pnpm dev:web`: API plus Vite, for the browser. Both use
  `~/.config/reeve-dev`, at first a copy of the real books (`pnpm dev:refresh` copies again), and those
  ports: to look at a change, start a server on a scratch home and port instead
  (`REEVE_HOME=<tmp> REEVE_PORT=<port> pnpm --filter @reeve/server dev`, then
  `REEVE_API_PORT=<port> npx vite --port <web-port> --strictPort` in `apps/web`).
- `pnpm check`: format check, lint, typecheck (tsc, then Effect's diagnostics through
  `@effect/tsgo`), `pnpm check:rules`, tests, and the property suite when the engine or the
  contract changed (together `pnpm check:push`, the pre-push hook),
  end-to-end tests, then `pnpm check:desktop`, which builds the web app and `apps/desktop`, fails
  when a bundle loads anything but a Node builtin, `electron` or ws's optional native modules, and
  starts the bundled server and CLI outside the repo.
- `pnpm check:affected` checks what your uncommitted changes can break. Run it before you
  commit: the pre-commit hook (`pnpm check:commit`) runs the same checks on the staged tree, but only the tests the commit edits.
- Heavy commands run one at a time on this machine, direct Vitest and Oxlint runs included. One that
  prints `Waiting, not stuck` starts by itself: let it wait. Put `node scripts/heavy.ts` in front of a
  direct `tsc` or build ([fence rules](docs/rules/fence.md)).
- `pnpm test` runs Vitest without the property suite; `npx vitest run packages/engine` runs the engine's tests. Engine tests
  use `scratch()` and `call(name, input)` from `packages/engine/test/helpers.ts`.
- `pnpm test:e2e` runs `packages/e2e/test/*.e2e.ts`: it builds the web app, starts the real server
  per test on a scratch home and a free port, seeds it through operations (`app.run`) and drives
  a headless browser: `REEVE_E2E_BROWSER`, else Playwright's headless shell, else, with a notice, an
  installed Chromium, Chrome, Brave or Edge. Tests never download one: `mise run setup` does, and
  `pnpm browser:install` after `playwright-core` changes. `REEVE_E2E_WEB_DIR` serves an existing build.
- After changing the catalog, `pnpm catalog:generate`; after changing a schema, `pnpm db:generate`.
- `pnpm package`: the macOS app, ad-hoc signed, into `apps/desktop/release/` (gitignored). Try it
  without touching the running app: `REEVE_HOME=<scratch> REEVE_PORT=<port>
  release/mac-arm64/reeve.app/Contents/MacOS/reeve --user-data-dir=<scratch>`. Its CLI is
  `reeve.app/Contents/Resources/bin/reeve`.
- `pnpm package:pi`: the Pi Roam app, as a plugin folder in `apps/pi/release/` (gitignored). Try it in a
  test server of Pi's: `pnpm test:e2e pi-` ([pi rules](docs/rules/pi.md)). Load it into the owner's
  running Pi only when they ask, with `pnpm pi:install`.
- `pnpm brand:generate` draws the logo and every icon from `scripts/generate-brand.ts`.
