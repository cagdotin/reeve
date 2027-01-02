# The package map

This page says which process and which package does what, for people who are about to read the code. When a change moves the job of a process or a package, update this page in the same commit.

## Processes

```mermaid
flowchart LR
  web[Web app] -->|HTTP + SSE| srv
  desk[Desktop app] -->|server.json names a live server| srv
  desk -.->|no server: spawns and restarts| child[server child]
  cli[reeve CLI] -->|server.json names a live server| srv
  mcp[reeve mcp, stdio] -->|server.json names a live server| srv
  cli -.->|no server| eng[engine in-process]
  mcp -.->|no server| eng
  srv[reeve serve: HTTP API, MCP, change feed, engine] --> books[(books/*.sqlite)]
  eng --> books
  child --> books
  pi[Pi Roam: page, agents] -->|Pi's signed-in connection| piapp[cagin.reeve, in Pi's server]
  piapp -->|server.json names a live server| srv
  piapp -.->|no server: supervises| child
```

Every process opens a book the same way. A book is one SQLite file in WAL mode. Each write operation is one immediate transaction and one undo step ([boundaries rules](../rules/boundaries.md)). When the CLI runs the engine next to a server, SQLite's lock makes the two take turns.

:::More{title="What does each process do?"}

- **`reeve serve`** runs the server on 127.0.0.1, port 4620 by default. It serves the API at `/api`, OpenAPI at `/api/openapi.json`, MCP at `/mcp`, the SSE change feed at `/api/events`, and the built web app. It claims its home with a lock, writes `<home>/server.json` once it listens, and removes the file when it closes.
- **`reeve <command>` and `reeve mcp`** go through `connect()`. If `server.json` names a server that answers `/api/health` with the same contract, every call goes there over HTTP. With no server, a dead pid, or a refused connection, the engine runs in-process. `connect()` reports a server that has another contract or does not answer ([boundaries rules](../rules/boundaries.md)).
- **The desktop app** attaches to the server that `server.json` names, or spawns one as a child. It restarts the child when it crashes, says so when the server stops answering, and loads the web app from the server's origin. Quitting stops the child. An attached server keeps running ([scope rules](../rules/scope.md)).
- **The Pi app** runs in Pi Roam's server. It attaches to the server that `server.json` names, or has one supervised by `apps/pi/bundle/supervisor.ts`, which runs the desktop app's `backend.ts` in a process of its own. The page and the agents reach reeve only through it ([pi rules](../rules/pi.md)).
- **Another app's page** can hold the web app itself. `apps/web/src/pi/mount.ts`, built by `build:pi`, draws the app in a shadow root and sends every server call through the `fetch` that the host gives ([shell rules](../rules/shell.md)).
- **The demo** on the website is the web app with the server and the engine in the same page. `apps/landing` answers the app's requests with the server's API over SQLite compiled to WebAssembly. Nothing leaves the browser.
- **The web app** calls operations by name over HTTP. It refreshes a book's queries when the change feed names the book.

:::

## The home

`<home>` is `REEVE_HOME`, else `$XDG_CONFIG_HOME/reeve`, else `~/.config/reeve`. It holds the books, their backups, the bank key, and the files that programs use to find the server.

:::More{title="Which file is which?"}

| Path                                | What                                                                                         |
| ----------------------------------- | -------------------------------------------------------------------------------------------- |
| `<home>/books/<id>.sqlite`          | One book: its ledger, budget, rules, schedules, reports, receipts and undo log               |
| `<home>/books/<id>.sqlite-opened`   | Which `-wal` belongs to that file ([boundaries rules](../rules/boundaries.md))               |
| `<home>/backups/<id>/`              | Automatic copies of a book: daily ones and one before each update                            |
| `<home>/bank/`                      | The bank provider's private key (mode 0600) and application id, never in a book              |
| `<home>/receipts/<book>/<receipt>/` | The book's receipt photos, one folder per receipt ([purchases rules](../rules/purchases.md)) |
| `<home>/config.json`                | `defaultBook`, the book an operation uses when `book` is left out                            |
| `<home>/server.json`                | `url`, `pid` and `version` of the running server                                             |
| `<home>/.server-lock`               | The lock a running server holds                                                              |

:::

## Packages

Packages depend in one direction: `contract` ← `engine` ← `mcp` ← `server` ← `cli`, with `client` on `engine`, and `ui` ← `apps/web` ([boundaries rules](../rules/boundaries.md)).

### packages/contract

It holds what every client shares: the types, the list of operations, and the plain functions that both sides run.

:::More{title="Files in packages/contract"}

- `domain.ts`: the Effect schemas and tagged errors.
- `catalog.ts` and `catalog/<domain>.ts`: every operation, declared once.
- `api.ts`: the HttpApi definition, generated from the catalog plus `AppGroup`.
- `client.ts`: the typed `fetch` client.
- `operations.ts` and `routes.gen.ts`: calling operations by name from the browser.
- `caller.ts`: the name a request may give.
- `rules.ts`: dates, money, and `computeBudget`.
- `report-inputs.ts`: a report's settings as its operation's input, for the pages, the widgets, and `run_saved_report`.
- `receipts.ts`: line arithmetic, units, allocation, matching scores, and splits of receipts.
- `targets.ts`: budget targets as structured data, their plain sentences, and Actual's editor checks ([budget rules](../rules/budget.md)).
- `monte-carlo.ts`: Actual's Monte Carlo retirement simulation. The engine runs it, and the browser reads defaults and labels from it.

:::

### packages/engine

It is the domain on SQLite, through Drizzle: everything that reads or changes a book.

:::More{title="Files in packages/engine"}

Each further domain is one folder with its own `handlers.ts`.

- `db/`: the schema, the bundled migrations, `openDatabase`, and the undo triggers.
- `ledger/`: accounts, categories, payees, transactions, and the register. Categories nest inside groups, up to the book's `categoryDepth` ([model rules](../rules/model.md)).
- `budget/`: the computed budget view, with each category's rolled-up total, and the budget actions.
- `rules/` and `schedules/`.
- `imports/`: bank-file parsers, reconciliation, and CSV and backup export. It also derives the payee from a line's text, through per-country profiles in `payee-profiles.ts`, for files and bank sync alike ([bank rules](../rules/bank.md)).
- `bank/`: read-only bank sync through a provider the person registers. It has the provider's adapter, the mapping to import rows, the fetch budget, and the scheduler.
- `reports/`: each widget's report, the dashboards, and the widgets. The balance forecast projects schedules forward, and Monte Carlo simulates a retirement plan. Both run in the engine.
- `templates/`: budget targets. They are Actual's goal and cleanup templates in category notes, read and written as structured targets ([budget rules](../rules/budget.md)).
- `receipts/`: itemized receipts with their own tables in `receipts/schema.ts`, matching, applying as splits, products, prices, and photos on disk ([purchases rules](../rules/purchases.md)).
- `books.ts`: the `Books` service, which creates, opens, and lists books, and holds the default book and the change stream.
- `home.ts`: the home's files.
- `operations.ts`: the handlers and `runOperation`.

:::

### packages/mcp

It turns the catalog into MCP tools, on Effect's `McpServer`.

:::More{title="How packages/mcp runs the tools"}

`stdioLayer` runs them through the CLI's connection. `httpLayer` runs them on the server's `Books`.

:::

### packages/server

It serves the API, MCP, the change feed, and the web app over HTTP, in one router.

:::More{title="Files in packages/server"}

- `index.ts`: `startServer`, the Effect HttpApi server.
- `operations.ts`: runs every endpoint through `runOperation`.
- `app.ts`: the health, connection, and change-feed endpoints.
- `receipt-photos.ts`: the route that streams a receipt photo's bytes.
- `home-claim.ts`: the home lock.

:::

### packages/client

It decides where a call runs: on a running server, or on the engine in this process.

:::More{title="Files in packages/client"}

`connect()` gives the `Connection` service. `remote.ts` runs a call over HTTP and `embedded.ts` runs it in-process. `findServer` is the probe that `connect()` shares with `reeve serve` and the desktop app.

:::

### packages/cli

It is the `reeve` command, on `effect/cli`.

:::More{title="Files in packages/cli"}

- `commands.ts` and `schema-flags.ts`: generate a command for each catalog entry with a `cli` field.
- `render.ts`: prints results.
- `skill.ts`: writes the agent skill.
- `reeve.ts`: adds `serve`, `mcp`, `skills export`, and the shared `--book` flag.

:::

### packages/ui

It is the UI kit, and it imports no reeve package.

:::More{title="Files in packages/ui"}

It has styled wrappers around `effect/ui/kit`, one file per control. Beside them are the charts (`charts/`, drawn as SVG), the icon list, and `styles.css` with the design tokens and fonts.

:::

### packages/e2e

It tests the web app end to end against the real server, with `pnpm test:e2e`. Bank-file fixtures are in `fixtures/`.

### apps/web

It is the web app, built with Vite on Effect UI (`effect/ui`), so reeve is one Effect program from the ledger to the screen.

:::More{title="Files in apps/web"}

- `routes.ts` names every address, and `pages.ts` the component that draws it. Each page loads on its own.
- `api/operations.ts` has one line for every read and write of the server.
- `connection/` follows the change feed and refreshes the open book's queries.
- A slice (`src/<slice>/`) holds its views in `components/`, its browser services in `services/`, and its plain rules beside them. What every slice shares is in `src/components/`.

Some pages have an operation of their own that reads what they show:

| Page                  | Operation                         | Rules                                            |
| --------------------- | --------------------------------- | ------------------------------------------------ |
| An account's overview | `account_activity`                | [ledger](../rules/ledger.md)                     |
| Payees, recent first  | `payee_activity`                  | [rules and payees](../rules/rules-and-payees.md) |
| Rules                 | `rule_activity`                   | [rules and payees](../rules/rules-and-payees.md) |
| Schedules             | `schedule_activity`               | [rules and payees](../rules/rules-and-payees.md) |
| Receipts              | `receipt_activity`                | [purchases](../rules/purchases.md)               |
| Products              | `product_activity`, `get_product` | [purchases](../rules/purchases.md)               |

The other pages are the budget, an account's register, reports, settings, and docs.

:::

### apps/desktop

It is the Electron shell: a window, and a server child when no server runs.

:::More{title="Files in apps/desktop"}

- `main.ts`: owns the window.
- `backend.ts`: attaches to a server, or spawns and restarts the child in `server.ts`.
- `problem.ts`: the page that says why there is no server.
- `preload.ts`: gives the web app `window.reeve`.
- `cli-link.ts`: puts the shipped `reeve` on the PATH.

:::

### apps/landing

It is the website: the landing page, and a demo of the app that runs in the browser with no server. `pnpm build:landing` builds both into `apps/landing/dist`. Each push to `master` publishes them to GitHub Pages (`.github/workflows/landing.yml`).

:::More{title="Files in apps/landing"}

- `src/page/`: the landing page, one Effect UI component that the build renders to plain HTML.
- `src/demo/node/`: what stands in for Node's modules in the page. `sqlite.ts` is `node:sqlite` over SQLite's WebAssembly build. What a page cannot do, such as writing a file, says so.
- `src/demo/books.ts`: the engine's `Books` service with one book, in memory.
- `src/demo/serve.ts`: the server's API as the `fetch` that the web app calls.
- `src/demo/saved-demo.ts`: keeps the book in IndexedDB. An edited demo lasts until the month changes, and an untouched one until the next day.
- `src/demo/data/`: the made-up year of money, always up to today.
- `vite.demo.ts`: builds the web app for `/reeve/demo/` and puts the stand-ins in place.

:::

### apps/pi

It is reeve as an app in Pi Roam ([pi rules](../rules/pi.md)).

:::More{title="Files in apps/pi"}

The plugin's sources are in `src/`, and `bundle/supervisor.ts` runs the server. `scripts/package-pi.ts` writes the folder that Pi loads.

:::

## Reports

Each of Actual's dashboard widgets is an operation, so agents get the same numbers as the app's cards and pages. The operations are in `contract/src/catalog/reports.ts` and their code is in `engine/src/reports/`. The cards are in `apps/web/src/dashboards/components/report-bodies.ts` and the full pages in `apps/web/src/reports/components/`. What a report or a widget must do is in the [reports rules](../rules/reports.md).

:::More{title="How are reports and widgets stored?"}

Saved reports live in `custom_reports`. A row of `widgets` holds everything its widget shows. The report's settings and accounts are in `definition`. Its title, look, and fixed scope are in `config`. Local Home widgets have no `definition`.

Adding a widget from a saved report copies the report. A full report page opened from a widget (`?widget=`) saves back to that widget only.

`reports/initialize.ts` converts old records and seeds Today once at book open, before schedules advance. It clears the undo and redo from before the upgrade once, and later writes use normal undo. Private legacy JSON stays unchanged.

Transactions and Payees each hold an optional stack of up to three report widgets per book (`list_page_widgets`, `add_page_widget`, `move_page_widget`). The stack is a `dashboard_pages` row with `host` set, which the dashboard operations never touch. Listing dashboards is read-only, and the default one belongs to the book.

:::

:::More{title="How does the app draw a widget?"}

`dashboards/widget-specs.ts` is the one registry of widget types. It gives each type its kind (report, summary, work list, or text), default title, minimum size, add-menu entry, and font-size support. It also has the whole-number settings that Widget settings offers, such as Coming up's days ahead, and where the widget leads.

Home's local widgets are in `dashboards/components/`: the month's status, category pace, account balances, coming up, and latest transactions. Each reads its own query. Content that holds links of its own is not wrapped in the widget's target.

`WidgetCard` renders any widget in the box its host gives it. `WidgetResult` (`widget-result.ts`) tells apart a first load, a failed load with Retry, an empty result, and a failed refresh over kept figures. Three kinds of widget say what is wrong and offer Remove: a type the registry does not know, an old widget whose report was already gone, and one with unreadable settings.

A report that follows accounts runs with its effective scope (`effectiveScope` in `contract/src/rules.ts`). That is the full report's scope, a fixed scope, the page's scope for a widget on Transactions or Payees, or else the widget's own settings. The report operations AND that `scope` with their conditions.

:::

:::More{title="How does arranging a dashboard work?"}

Home's Dashboards tab (`dashboards/components/HomePage.ts`) creates, renames, duplicates, reorders, resets, and deletes dashboards, and picks the one that opens by default. `/?dashboard=` names a dashboard, and `/` alone is the book's default, so a launch or a reload opens that one. If `?dashboard=` names one that is gone, the default shows under an info alert.

Arranging is an explicit mode. `DashboardGrid` saves each completed drag, resize, or arrow-key step as one `update_widgets`, which is one undo step, and shows it until the refetch lands. The arrow keys on a card's handle move the card, and Shift with them resizes it (`nudge` in `grid-layout.ts`).

Below a 720px container the grid is one column in reading order: row, column, id. Move up and Move down exchange a card with its neighbour (`swapWithNeighbour`).

:::

:::More{title="Which addresses do reports have?"}

Home holds Dashboards and Reports as two tabs. `/reports` is All reports, and every report keeps the tabs. After them, the bar's `context` slot has a link to All reports, or to the dashboard for a widget's report, and the report's name (`reports/components/ReportName.ts`). `/reports/library` redirects to `/reports`, and `/reports?page=` to `/?dashboard=`.

A tab marked `resumes` in `shell/nav.ts` links to the page of it that this window showed last in the book (`shell/trail.ts`, memory only). The sidebar's Home, the phone bar, and `h` do the same. Reports always opens the list.

A report page keeps its unsaved settings in the address as `explore` (`reports/explore.ts`) and replaces the history entry on each change. Its Save menu writes them over the widget or saved report it shows, or into a new one. Back and Forward return the page's one scroller to where that entry was (`shell/services/RememberScroll.ts`).

:::

:::More{title="How does a figure open its transactions?"}

A figure that names an exact record set opens those records in the frame's pane. A row opens its editor there, with a way back to the list. The records come from an operation beside the report, over the same lines. Each row says what it counts toward the figure (`FigureRecords`), so the list sums to the figure.

`FigureRecordsList` in `figures/components/figure-records.ts` draws the list. Spending's category cells use it with `spending_transactions`. The Budget page's spent and received cells and its group totals use it with `budget_transactions`, where a parent includes its subcategories. A figure without such an operation has no record action.

:::

:::More{title="Where do the figures come from?"}

Most reports read the report lines of `reports/lines.ts`. There is one line per posting on an asset or liability account, with its counterpart category or transfer account. Opening balances are lines with no category. Transfers and opening balances count as they do in Actual.

- `budget_analysis_report` (Budget Analysis) shows, for each month, what the expense categories were budgeted and spent, and the running balance, from the computed budget (`budget/view.ts`). Last month's overspending is reset by categories that do not roll it over. Only category filters apply.
- `sankey_report` (Sankey) is Actual's flow graph, in `reports/sankey-graph.ts`. "Spent" runs from payees through income categories and accounts to category groups and categories, and opening balances come in as "Starting Balances". "Budgeted" runs from income through the budget to what each category was given, with the month before's carry-in and the next month's hold. Money that entered the budget without an income category is "Other income". The columns, the top-N fold into "Other", and the sort orders are Actual's.
- `age_of_money_report` (Age of Money) uses Actual's FIFO lots over budget accounts and leaves out transfers between them. The age is the average of the last ten outflows, per day, week (from Monday), or month.

:::

## Purchases

Receipts, products and item spending are part of the engine and the web app like everything else ([purchases rules](../rules/purchases.md)). The ledger needs none of it to read a transaction: `engine/src/receipts/compatibility.ts` is the one way from ledger code to receipts. It keeps their references right when payees, categories or transactions are merged.

## Scripts

Scripts in `scripts/` generate code, run checks, and build releases. [Fence](../rules/fence.md) covers the checks.

:::More{title="Which script does what?"}

| Script                         | What                                                                                                                                                                                      |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `scripts/bundle-migrations.ts` | Writes drizzle-kit's migrations into `engine/src/db/migrations.gen.ts`. `pnpm db:generate` runs it.                                                                                       |
| `scripts/routes.ts`            | Writes each operation's method and path into `contract/src/routes.gen.ts`. `pnpm catalog:generate` runs it.                                                                               |
| `scripts/check-desktop.ts`     | Builds the web app and `apps/desktop`, fails when a bundle loads a module it does not carry, and starts the bundled server and CLI outside the repo. It is the last step of `pnpm check`. |

:::

## Next

:::Links

- [Boundaries](../rules/boundaries.md) Why the packages are split this way, and how to add an operation.
- [Testing](testing.md) What the tests cover and where a new one goes.
- [Model](../rules/model.md) The domain that the engine works in.

:::
