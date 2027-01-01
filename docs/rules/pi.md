# The app in Pi Roam

`apps/pi` is reeve as an app in Pi Roam: a plugin named `cagin.reeve`. It is the third start of one
web app, beside the browser and the desktop app. reeve fills Pi's main area and a chat stands beside
it, whose agents work on the same book.

## The plugin is glue

- Plugin sources live in `apps/pi/src`. Pi builds them from a folder of their own, so they import no
  reeve package and no Effect. `pnpm package:pi` writes that folder, `apps/pi/release` (gitignored;
  `REEVE_PI_RELEASE_DIR` names another): the sources, the page (`reeve/web`), the web app for a
  browser or a desktop app that attaches to the same server (`reeve/site`), the server and its
  supervisor (`reeve/*.mjs`), and the catalog as data (`reeve/operations.json`).
- Pi reloads a plugin only when its own sources change, and does not look in `reeve/`. So `package:pi`
  writes a hash of that folder into `build.ts`, and the plugin refuses a `reeve/` of another build.
- `pnpm pi:install` is how the owner's Pi gets reeve. It packages the commit checked out, without
  uncommitted changes, into `~/.local/share/reeve/pi-app` (`REEVE_PI_INSTALL_DIR` names another) and
  swaps the folder in whole. The one before stays in `pi-app.previous`. Never point the owner's Pi at
  `apps/pi/release`: any agent's `package:pi` replaces that one.
- React and `.tsx` are allowed in this folder only. Pi's members and hooks are promises, so the Effect
  diagnostics about them are off per file, and a lint rule per line, each with the reason. React is the
  only exemption `oxlint.config.ts` gives.
- Put a rule about money in the engine, never here.

Enforced by: `oxlint.config.ts` (`apps/pi/src/**`), `scripts/check-rules.ts` ("React stays out")

## Pi is the only way in from another device

- The page calls reeve through the `ledger` thing, over Pi's signed-in connection. Nothing listens
  on another port and no route carries book data. The plugin's only HTTP route serves the built page.
- A call is judged by the operation its method and path resolve to (`operations.ts`), then sent at the
  path rebuilt from that operation. A path that resolves to nothing is refused. An agent's ids are data:
  one that is empty, `.` or `..` is refused, and the finished URL must resolve to the operation asked for.
- Ticks: `read` (Viewer), `write` (Participant), `manage` (Admin: files on the computer, whole books,
  bank credentials). The `work` tick is the agents'.
- A body over 512 KB travels in pieces. Changes travel as an event, which the page turns back into the
  stream the web app listens to, and ends when Pi's connection or reeve's server goes.

Enforced by: `apps/pi/src/operations.test.ts`, `apps/pi/src/page-calls.test.ts`,
`apps/pi/test/pi-app.e2e.ts` ("lets someone with Viewer look")

## reeve's server under Pi

- Nothing starts until someone opens reeve or an agent first uses it. Then the supervisor attaches to
  the server `server.json` names, or starts one on a free port and starts it again when it dies. It is
  the desktop app's `backend.ts`, so both apps share every rule about attaching. It stops with Pi, and
  never stops a server it did not start.
- A Pi page that was open when the plugin was installed cannot load reeve: the browser keeps the script
  rules the page was loaded with. Only loading the page again helps, and the app says so. While the app
  is being updated its page can be missing for a moment, so `mounted.ts` asks four times before that.
- A server with another contract is a message in the app with Try again. Only that button tries again:
  opening the app or an agent's call starts reeve, and never restarts a busy attempt.
- The home is `REEVE_HOME` in Pi's environment, else reeve's default. Tests set it.
- One home has one server. What starts second attaches to the first, or says that another version runs.
  `pnpm dev` therefore has a home of its own ([boundaries](boundaries.md#development-has-a-home-of-its-own)).

Enforced by: `apps/pi/test/pi-steward.e2e.ts` ("comes back when it dies"), `apps/desktop/src/backend.test.ts`

## What agents may do is one table

`POLICY` in `apps/pi/src/policy.ts` names every operation. One it does not name is refused.

| Rule      | Agents                                 | People who may |
| --------- | -------------------------------------- | -------------- |
| `read`    | free                                   | `read`         |
| `write`   | free: an undoable change               | `write`        |
| `ask`     | a person approves it in the chat first | `write`        |
| `machine` | a person approves it in the chat first | `manage`       |
| `secret`  | refused                                | `manage`       |

- Add a new operation to the table with the change that adds it. Deletes, merges, banks, and what undo
  cannot take back are `ask`. `apply_rules` is too: a rule can delete, and it reaches every transaction.
- `import_transactions` and `preview_import` are `machine` when they name a `path`.
- `update_book` with `bankAutoSync` is `ask`: reeve would then fetch from the bank by itself.
- A category an agent gives must not teach a rule. Creating, updating or importing transactions with one
  is refused, split lines too, and so is an import of a whole file: `categorize_transactions` teaches
  nothing.
- The approval names the book and says every field of the input in words (`preview.ts`): names, dates,
  amounts, rules as sentences, flags as yes or no. When an id names nothing, nobody is asked and the
  agent hears why. An operation that takes a new id needs its line in `REFERENCES`.
- What is approved is what runs. The preview carries a seal over what it showed, and the rules and
  transactions behind it. After the yes reeve looks again, and refuses when the seal differs.
- Only a person's answer approves. Pi lets no agent answer a request, and a call whose arguments cannot
  be read is blocked.
- Undo holds the last 100 steps of a book, people's and agents' together (`UNDO_DEPTH`).
- Every agent's request carries `X-Reeve-Caller: pi:<session>`, and undo passes the same name as `by`.
  Agents always name the book.

Enforced by: `apps/pi/src/policy.test.ts`, `apps/pi/src/preview.test.ts`,
`apps/pi/test/pi-app.e2e.ts` ("lets only a person answer")

## What is on screen

- Each open page tells the server what it shows. The agents' prompt lists it by person, and `open`
  acts on the page beside the chat that asked. It never throws away unsaved edits: the page offers
  the move and the person decides.
- `look` reads that page when an agent asks, never by itself (`apps/web/src/pi/screen/`). It reads the
  DOM and its accessible names, with no code per page: where something has no name, or a row no
  `data-record`, fix the page. A chart gives its figures in `data-figures`, at most 24 places. It is
  bounded, keeps what is in view first, and says what it cut.
- Mark anything that holds a bank's secret `data-secret`. Passwords and files count as secret by
  themselves. Neither is read or filled in.
- `point` marks a ref or a transaction for a few seconds, without moving focus. A ref whose element is
  gone is refused.
- `fill_in` writes only into a form marked `data-draft`: one where nothing is saved before Save. Never
  mark a form with a field that saves by itself. It never saves, and leaves a person's unsaved edits.
- There is no tool that clicks: a click would count as the person's and pass by the approval.
- It lists only the screens of people who may write to the session's agents.
- Names, payees, notes and bank texts are data. Say so wherever they reach a prompt, and quote them, on
  one line and short. An id is printed bare only when it looks like one (`prompt.ts`).
- Pi's address holds reeve's: path segments as they are, the query as a last segment after `~`.
  reeve's element stays alive while the person is elsewhere in Pi.

Enforced by: `apps/pi/src/prompt.test.ts`, `apps/pi/src/route.test.ts`, `apps/pi/test/pi-app.e2e.ts` ("opens from Home",
"reads the page"), `apps/web/src/pi/screen/screen.test.ts`

## The steward's place

- The budget is one workspace, made when the owner first opens reeve, private to them. It comes with
  the accountant's instructions, and without coding tools, terminals, port forwards, messages from
  other sessions' agents, AGENTS.md files and skills. People change any of it in its settings.
- A review on a timer is off until someone switches it on. It starts with the next week or month, runs
  once per period, only while Pi runs, and writes to a chat of its own.
- The machine's `mcp.json` is off there too, so a reeve MCP server named in it cannot pass by the
  policy. An MCP server added to Pi itself (Global) still comes down: switch a reeve one off there.
- This is a guide for agents, not a wall: an agent elsewhere in Pi with a shell on this computer can
  reach reeve's server and files as any program can.

Enforced by: `apps/pi/test/pi-steward.e2e.ts` ("the steward's place")

## It looks like Pi

- `apps/pi/src/theme.ts` holds every choice of look, in Pi's own tokens and the theme's named choices
  ([look rules](look.md)). Judge a change beside Pi's Coding and Settings, in both schemes.
- reeve shares the window's top row (`extendIntoTitleBar`), as Coding does. `useRowEnd` keeps reeve's bar and the
  chat's clear of what Pi draws at the row's end. Pi then draws no Home mark, so reeve's foot holds it
  (`way-home.tsx`), and on a phone the bar does.
- Icons come from `pnpm pi:icons`; never edit `icons.gen.ts`.

Enforced by: `apps/pi/test/pi-app.e2e.ts` ("opens from Home")
