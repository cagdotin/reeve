# Scope

What reeve is, what it leaves out, how it uses Actual Budget as the reference, and how it ships on
the desktop.

## reeve replaces Actual for one person on one computer

reeve is a budget for one person on one computer. It aims for feature parity with
[Actual Budget](https://github.com/actualbudget/actual)'s budgeting and accounting: accounts, the
register, categories and the budget (envelope and tracking), payees, rules, schedules, budget targets,
tags, reports and dashboards. One process owns the data on one machine, so there is no merge, no conflict
resolution and no account to sign in to.

- Never add a sync server, CRDT sync, authentication, the YNAB or Actual importers, or self-update.
- reeve starts in a browser, as a desktop app, and as an app in Pi Roam. Other devices, other people and
  agents come in through Pi, which knows who they are ([pi rules](pi.md)). One process still owns the
  data.
- Never add a cloud AI model, an agent or a key for one. reeve may read text from a photo with what
  the computer itself has. Everything smarter is an agent outside reeve, which works through MCP,
  the CLI or reeve's app in Pi Roam.
- Keep importing bank files (CSV, OFX, QFX, QIF, CAMT), exporting transactions as CSV, and backing
  up and restoring a book (`export_book`, `restore_book`).
- Bank sync is part of reeve. It is read only, and goes through a provider the person registers
  themselves. Its rules are in [bank sync](../technical/bank-sync.md).

Departure from Actual: the data model is a double-entry ledger where Actual keeps single-entry
transactions. Nothing syncs with Actual or imports from it, so the model is free to differ. reeve
keeps Actual's results.

## Look in Actual first, then decide

Actual's behavior is the reference, so budgeting rules (envelope rollover, holds, tracking budgets,
rules, schedules) do not drift into new designs.

- Before designing a feature, read how a clone of Actual does it (`packages/loot-core/src/server/`
  and `packages/loot-core/src/shared/`) and port its tests to `packages/engine/test/`.
- reeve does not have to match Actual one to one. Fix what is buggy there, handle a case better, or
  go further.
- Write every deliberate departure down where its topic's rules live: what Actual does, what reeve
  does, and why.
- Test reeve against the rules it states, not against Actual's output. No suite compares reeve's results
  with Actual's ([testing](../technical/testing.md)).
- Bank-file parsers follow Actual's (`transactions/import/`), so a file Actual reads reads the same
  in reeve. The exception is where Actual guesses, because a wrong amount or day is worse than a row error
  ([bank rules](bank.md#what-a-bank-file-does-not-say-is-asked-not-guessed)).

## The name is reeve, lowercase

Write reeve in lowercase everywhere: prose, the wordmark, window titles, the app bundle
(`reeve.app`), the CLI, the MCP server, packages (`@reeve/*`) and the home (`~/.config/reeve`), even
at the start of a sentence. Only environment variables are in capitals (`REEVE_*`).

The code knows no earlier name of the project: add no compatibility layer for one, in variables,
paths or browser preferences.

## The desktop app attaches to the server or spawns one

`apps/desktop` is an Electron shell that uses a server already running, or spawns one as a child. It
never runs the server in its main process. There, a crash in the engine would take the window down, and a
second server would start beside a running `reeve serve`.

At launch, and whenever its server is gone, `apps/desktop/src/backend.ts` applies `findServer(home)`
([boundaries](boundaries.md#clients-find-the-server-through-serverjson)):

| `server.json`                                                         | The app                                                  |
| --------------------------------------------------------------------- | -------------------------------------------------------- |
| absent, a dead pid, or a refused connection                           | spawns a server child                                    |
| names a server that answers `/api/health` with this contract          | attaches to it, and never stops it                       |
| names a server with another contract, one that hangs or answers wrong | shows the problem in the window, with Try Again and Quit |
| does not read as `ServerInfo`                                         | shows the problem in the window, with Try Again and Quit |

Starting and replacing a server:

- The child is the app's own binary with `ELECTRON_RUN_AS_NODE=1` running the bundled `server.mjs`
  (`apps/desktop/src/server.ts`). It reports over IPC that it listens or why not. On SIGTERM, on SIGINT
  or when the IPC channel drops, it closes cleanly and removes its `server.json`.
- A new child listens on `REEVE_PORT` or 4620. A restarted one listens on the port of the child before
  it, so the window's origin stays the same. When the port is taken, the app probes again and attaches,
  or spawns on any free port.
- The app checks an attached server every second. When that server ends or `server.json` stops naming it,
  the app applies the table again.
- A child that exits, or does not listen within 20 s, is replaced after a backoff from 0.5 s,
  doubling. One that ran 30 s counts as healthy. After five failures in a row the window shows "The
  reeve server keeps stopping" with the child's last stderr lines.
- A child the system cannot spawn (a missing binary, no permission) is not retried. The window says
  so at once, with the system's reason.

A server that does not answer:

- The app asks its server for `/api/health` every 5 s, attached or child (`apps/desktop/src/silence.ts`).
  After 24 misses in a row, two minutes, the window says "The reeve server does not answer". When the
  server answers again, the message goes away by itself.
- The app never stops a silent server by itself, because nothing outside the process tells a busy server
  from a hung one. The engine is synchronous, so a long write answers nobody (rules on 20,000 rows once
  took 82 s), and a wait for a lock uses no CPU either.
- For its own child the page offers Restart Server, which ends the job the server is doing. For an
  attached server it names the pid and offers only Quit.
- Keep the wait well above the longest job known.

The window and its problems:

- The window loads the web app from the server's own origin, so every request is same-origin. In
  development it loads Vite (`REEVE_DEV_URL`).
- Show a problem in a view over the window's page (`apps/desktop/src/problem-view.ts`), never a
  native dialog and never in place of the page. What the person typed is then still there when the
  server answers, or after Restart Server. Replace or stop nothing without the person.
- The message takes the keyboard only while reeve is the active app, and otherwise when the person
  comes back to the window. History's Back and Forward do nothing under it.
- A page loads again only when its server's address changed or its last load failed. If it holds
  unsaved edits the person is asked, and a refused load leaves the page as it is.

Quitting:

- Quitting asks every window first. Once all have closed (`will-quit`, `apps/desktop/src/quit.ts`),
  it stops the child the app spawned (SIGTERM, then SIGKILL after 5 s). "Keep editing" cancels the
  quit and leaves the server running. An attached server keeps running.
- On a busy Mac the process can stay about 10 s longer, with no window and its server already
  stopped. Chromium waits up to 10 s for its network process to write cookies and cache
  (`kMaxSecondsToWaitForNetworkProcess`), and has no switch for it. Killing the app sooner would cut that
  write off.
- To see that wait on a scratch app, send SIGSTOP to the child with
  `--utility-sub-type=network.mojom.NetworkService`, then quit.

What ships:

- The app ships the `reeve` CLI. Installed in an Applications folder, the app links `~/.local/bin/reeve`
  to it when no working `reeve` is there (`apps/desktop/src/cli-link.ts`).
- There is no update channel. `pnpm package` builds the macOS app with `publish` off, ad-hoc signed
  and not notarized. A new version is a new build.
- The app runs bundles, not the TypeScript sources the tests run. So a bundle that loads a module it
  does not carry would fail only in the app, which is why `scripts/check-desktop.ts` checks the bundles.

Enforced by: `apps/desktop/src/backend.test.ts`, `apps/desktop/src/silence.test.ts`,
`apps/desktop/src/quit.test.ts`, `scripts/check-desktop.ts` (the last step of
`pnpm check`)
