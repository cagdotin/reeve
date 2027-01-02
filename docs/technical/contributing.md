# Change reeve

This page takes you from a fresh checkout to a change that passes every check. Read it before your first edit, because one wrong command can touch your real budget.

## Set up

::::Steps

:::Step{title="Get the code and the tools"}

You need [mise](https://mise.jdx.dev). It installs the versions that reeve pins: Node 26, pnpm 12, and gitleaks.

```sh
git clone https://github.com/cagdotin/reeve.git && cd reeve
mise run setup
```

:::

:::Step{title="Run reeve on a scratch home"}

`pnpm dev` and `pnpm dev:web` use your real budget. To look at a change, start a server on a folder of its own and on another port:

```sh
REEVE_HOME=$(mktemp -d) REEVE_PORT=4700 pnpm --filter @reeve/server dev
```

In a second terminal, start the web app against that server:

```sh
cd apps/web
REEVE_API_PORT=4700 npx vite --port 5700 --strictPort
```

Open `http://localhost:5700`. You see a new, empty book.

:::

:::Step{title="Read the rules for your change"}

Open [the rules](../rules/README.md). Find the row that matches what you are about to do, and read that one file.

:::

:::Step{title="Check your work"}

While you work, run `pnpm check:affected`. It checks what your uncommitted changes can break. Run it before you commit too, because the commit hook runs only the tests you edited. Before you call a change ready, run `pnpm check:push`.

:::

::::

## Stay away from the real budget

:::Careful

`bin/reeve` without `REEVE_HOME`, and the `reeve` MCP tools, change the real budget in `~/.config/reeve`.

:::

To try a command, give it a scratch home:

```sh
REEVE_HOME=$(mktemp -d) bin/reeve accounts list
```

The tests get a scratch home by themselves.

## Where things are

| Folder            | What is in it                                                       |
| ----------------- | ------------------------------------------------------------------- |
| `packages/`       | The ledger, the list of operations, the server, the CLI, the UI kit |
| `apps/web`        | The web app                                                         |
| `apps/desktop`    | The desktop app                                                     |
| `apps/pi`         | reeve as an app in Pi Roam                                          |
| `apps/landing`    | The website: the landing page and the demo                          |
| `docs/`           | These pages and the rules                                           |
| `scripts/`        | Code generators and checks                                          |
| `tools/oxlint/`   | reeve's own lint rules and their tests                              |
| `.agents/skills/` | Instructions for coding agents                                      |

[The package map](packages.md) has the detail.

## What the checks do

| Command               | What it checks                                                                      |
| --------------------- | ----------------------------------------------------------------------------------- |
| `pnpm check:affected` | The packages you changed and those that use them.                                   |
| `pnpm check:push`     | Format, lint, types, rules, and tests of everything. It also runs before each push. |
| `pnpm test:e2e`       | The web app in a real browser, against a real server.                               |
| `pnpm check`          | All of the above, and the bundled desktop app.                                      |

If a check fails, its message says what to do. Fix the failure and do not go around the hook. The repo calls these checks the fence, and making one looser needs the owner's agreement. [Fence](../rules/fence.md) explains why.

Some files are generated. After you change an operation, run `pnpm catalog:generate`. After you change the database schema, run `pnpm db:generate`.

When your change makes a rule or a page here untrue, correct it in the same commit.

:::More{title="Where are the tasks?"}

Tasks live in octodo, in the workspace `REE`. `octo ls` shows the board, and `octo show REE-12` shows one task. Move a task to `done` when its work lands.

:::

:::More{title="How do I build the apps?"}

`pnpm package` builds the macOS app into `apps/desktop/release/`. `pnpm package:pi` builds the Pi Roam app into `apps/pi/release/`. Git ignores both folders.

Give a packaged app a scratch home too, or it opens your real budget:

```sh
REEVE_HOME=$(mktemp -d) REEVE_PORT=4700 \
  apps/desktop/release/mac-arm64/reeve.app/Contents/MacOS/reeve --user-data-dir=$(mktemp -d)
```

:::

:::More{title="How do coding agents work here?"}

`AGENTS.md` at the root of the repo holds their instructions. `/based` sends a task to the right set of steps in `.agents/skills/`.

:::

## Next

:::Links

- [The package map](packages.md) Which package does what, down to the files.
- [Testing](testing.md) Where a test goes, and how to add one.
- [Rules](../rules/README.md) Which rules file to read for your change.

:::
