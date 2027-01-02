# Boundaries

How the code is split and where each job lives: the book file, undo, the packages, the operation
catalog and what is generated from it, and how clients reach the server.
[Architecture](../technical/packages.md) describes which process and package does what today.

## Packages depend in one direction

Dependencies point one way: `contract` <- `engine` <- `mcp` <- `server` <- `cli`, where the package on the
right uses the ones on its left. `client` depends on the engine, and `ui` <- `apps/web`. The desktop app depends on all of them and ships
the CLI.

| Package    | Holds                                                                                        |
| ---------- | -------------------------------------------------------------------------------------------- |
| `contract` | schemas and errors, the operation catalog, the HTTP API, the `fetch` clients, pure functions |
| `engine`   | the domain on SQLite: `db/`, `ledger/`, `budget/`, one folder per further domain, `Books`    |
| `mcp`      | MCP tools generated from the catalog                                                         |
| `server`   | the HTTP server: API, MCP over HTTP, change feed, web app                                    |
| `client`   | `connect()`: a running server, or the engine in-process                                      |
| `cli`      | the `reeve` commands generated from the catalog                                              |
| `ui`       | the UI kit; imports no reeve package                                                         |

- Keep a domain (ledger, budget, rules, schedules, imports, reports, templates, bank) as a folder
  inside `engine`. They share one book handle and one transaction per operation, so a package each
  would add build edges without isolating anything.
- When both the engine and the browser need a rule, put it once, as plain code, in a `@reeve/contract`
  module (`rules.ts`, `report-inputs.ts`, `receipts.ts`, `targets.ts`, `monte-carlo.ts`). Never copy it.

Enforced by: `oxlint.config.ts` `no-restricted-imports` (`packages/contract/src/**`,
`packages/ui/src/**`, `packages/engine/src/**`)

## The browser bundle never holds the engine

The browser bundle (`apps/web`, the desktop preload) never imports `@reeve/engine`, Drizzle or Node
modules. It reads and writes through the server. The one page that holds the engine is the website's demo
(`apps/landing`), which has no server: it bundles the web app, the server's API and the engine as they are, and
replaces Node's modules. Do not change the engine for it. It may import Effect and any entry of `@reeve/contract`,
whose own lint keeps out Node and the engine.

The web app is Effect UI, so React has no place in the repo: no dependency, no import and no `.tsx` file.
A library that needs React, even as a peer, would bring it back. The one exception is `apps/pi`, whose page
is a part of Pi Roam's own React page ([pi rules](pi.md)). The exception covers its folder, its manifest, and
what only it needs in the lockfile.

Enforced by: `oxlint.config.ts` (`apps/web/src/**` and `apps/desktop/src/preload.ts`), `scripts/check-rules.ts` ("React stays out")

## A book is one SQLite file, read through Drizzle

A book is one SQLite file, as in Actual, because a budget is many small rows queried in aggregate and every
write must be atomic.

**The file and its name**

- A book is `<home>/books/<id>.sqlite`. `<home>` is `REEVE_HOME`, else `$XDG_CONFIG_HOME/reeve`,
  else `~/.config/reeve` (`defaultHome` in `engine/src/home.ts`). The id is a slug of the book's
  name, made unique with a number.
- A book id is one file name. Every path to a book comes from `bookFile` (`engine/src/home.ts`), which
  refuses an id that names a folder, `.`, `..` or nothing with `BookNotFound`, on every surface and in
  `config.json`. A file a person put in `books/` keeps its name as its id, spaces included.
- `<home>/config.json` names the default book. An operation that takes `book` uses it when `book`
  is left out or is `~`. With no default, reeve uses the first book. With no book at all, the first
  call creates "My Budget" (`Books` in `engine/src/books.ts`).
- Book settings (name, currency, budget type, formats) are rows of `settings`.

**Reading, and changing the schema**

- Read and write through Drizzle (`book.db`). Send aggregate SQL to the `node:sqlite` client
  (`book.client`).
- `openDatabase` (`engine/src/db/open.ts`) sets WAL, foreign keys, `synchronous = NORMAL` and a
  10 s busy timeout, and applies pending migrations.
- Change the schema only in the files `packages/engine/drizzle.config.ts` lists (`engine/src/db/schema.ts`,
  `engine/src/receipts/schema.ts`, `engine/src/bank/schema.ts`), with snake_case column names
  spelled out. Then run `pnpm db:generate`. It writes a migration under `packages/engine/drizzle/` and
  bundles every migration into `db/migrations.gen.ts`, so no bundle needs migration files at run time.
- Never edit a committed migration.

**Writing**

- A write operation is one `BEGIN IMMEDIATE` transaction. An operation declared `network: true`
  gets none: it opens one around each write so no HTTP call holds the lock. So does one declared
  `opensOwnWrites: true`, whose slow work on this computer comes before its write: `attach_receipt_photo`
  converts a photo. Two processes on one book take turns through SQLite's lock.
- An operation that can touch every transaction is a generator that yields between rows (`slicedHandlers`
  in `engine/src/operations.ts`). These are `apply_rules`, `import_transactions`, `create_rule`,
  `update_rule`, and the save of a bank sync.
  - `runInSlices` runs it as one transaction on a connection of its own and lets the server answer others
    every 20 ms (`SliceMillis`). Those others read the book as it was before.
  - Other writes in the process wait in `Books.inTurn`. Never write to a book outside it, not even a
    statement that changes no row from a read or a dry run. Waiting for SQLite's lock would stop the
    server, and the slices with it.
  - Once it has started, it finishes and is announced, even when its caller is gone.
- A write opens the book again after its turn comes (`inTurn` in `engine/src/run-in-book.ts`), since
  the book may have been deleted or its file replaced meanwhile. Use the book the callback is given,
  never one opened before the wait. `openWriter` never makes a file.
  Enforced by: `packages/engine/test/large-writes.test.ts`,
  `packages/engine/test/waiting-writes.test.ts`

**Exports and restores**

- A backup is a consistent copy of the file (`export_book`). `restore_book` opens it as a new book.
- `writeCheckedCopy` (`engine/src/db/copy.ts`) writes every copy of a book: it runs SQLite's
  integrity check on the copy and flushes it to disk.
- `export_book` writes the copy and its photos into a folder beside the target and moves them into place
  last, so a failure leaves the old backup. It refuses a path inside the home and a database with a journal
  beside it.
- An export killed between those moves leaves the replaced photos in `<path>.partial-*/replaced-receipts`.
  `restore_book` refuses that backup and says what to do. The next export to that path that succeeds moves
  the photos on to `<path>.interrupted-*`.
- To bring a backup back, use `restore_book`, which makes a new book. Never copy or move a file over
  `books/<id>.sqlite`. reeve catches a move, as described under "When the file changes on disk". It cannot
  tell a copy into the same file (`cp`) from the book's own writes, and such a copy corrupts the book.
- Deleting a book removes the file and its `-wal`, `-shm`, `-opened` and `-opened.lock` siblings.

**Automatic backups**

- reeve backs a book up by itself into `<home>/backups/<id>/` (`engine/src/backups.ts`).
  - It makes a `daily` copy on the first open of a local calendar day, and checks hourly while the book
    stays open. It keeps one for each of the latest 7 days.
  - It makes a `before-update` copy before a migration, and keeps 5.
  - It does not keep a copy equal to the latest twice.
- Rotation removes only files with reeve's own names, and only after the new copy passed its check. A copy
  dated after now, from a clock that ran ahead, does not count and is not removed.
- The copies of a book share one folder of receipt photos, `<home>/backups/<id>/receipts/<receipt>/<file>`
  (`engine/src/backup-photos.ts`).
  - A photo's file never changes under its name. So it is copied once, by name and not by content, through a
    `.partial` file, flushed and renamed.
  - Each backup copies the photos its copy's rows name and the folder lacks, also when the copy equals the
    latest. A row's file may still lie in the trash, and is copied from there.
  - A photo in the trash that no row names is not copied: a restored book has no undo steps to bring it back.
- A photo leaves that folder when no `*.sqlite` file beside it names it, whoever named that file. This is as
  careful as the rotation: it happens after the new copy passed its check, never while the book is damaged, and
  not while one of those files cannot be read or is no book. A photo that cannot be removed stays, silently.
- Photos never cost the book its copy, nor stop a migration. The copy gets its name first, then the photos
  follow.
  - `backupProblem` reports what could not be copied. It also reports a photo whose file is gone and that no
    backup holds, while the book still names it.
  - While a warning stands, each open and each hour tries the photos of every copy again. So a backup killed
    between the copy and its photos is finished too.
- `restore_book` brings photos from `<path>.receipts`, and those still missing from the folder `receipts`
  beside the backup. Move an automatic copy together with that folder.
  - A photo it finds in neither, or cannot copy from the shared folder, does not stop the restore: its id is in
    `missingPhotos`.
  - Older reeves could give a deleted photo's name to another photo. So a photo from the shared folder whose
    SHA-256 is not the row's counts as missing too.
  - Enforced by: `packages/engine/test/backup-photos.test.ts`, `packages/engine/test/backups.test.ts`
- Rotation also keeps the newest copy with the most balanced transactions, and the one with the most
  accounts, as long as the book has fewer. So a copy from before a loss stays until the book has as many
  again. `backupProblem` reports it when the book has under half.
- While `problemsOf` finds something in a book, reeve still copies it but deletes no older copy.
- reeve writes either warning, about lost content or about what `problemsOf` found, to `warning.txt` beside the copies, so every process reports it, and checks it
  again on each open.
- Deleting a book leaves its copies, and `check_book` lists them for its id. A new book never takes
  the id of a folder in `backups/`, so it is not judged by another book's copies.
- Without a `before-update` copy no migration runs: the book stays as it was, and opening it says why.
  A failed `daily` copy does not stop the book. reeve logs it. `list_books`, `check_book` and Settings show
  it as `backupProblem`. The same three show why a book without a `before-update` copy did not open.

**Migrations and damage**

- reeve refuses a book with a migration it does not know before it writes anything to it. It accepts the
  three `ABANDONED_MIGRATIONS` in `db/open.ts`: an experiment added them to real books and never landed.
  reeve leaves their table alone. Backups and exports carry it; `restore_book` copies only the tables
  reeve has.
- `check_book` (`engine/src/integrity.ts`) reports damage and unbalanced transactions, and lists the
  automatic backups. It also answers for a book that cannot be opened.
- A new book is made under another name and linked into place, so a book file of 0 bytes is always a
  damaged one. `Books` refuses it and never starts it afresh.
- One book never stops another. `list_books` lists a book that cannot be opened with its `problem`.
  The hourly schedule run and automatic bank sync handle each book on its own, log a failure
  and go on. A `StorageError` from opening a book says why in its message.

**When the file changes on disk**

- `Books` keeps a book's connection and compares its file with the one on disk before each
  operation. When another process deleted or replaced the file, it closes that connection and opens
  the file that is there now, so no write lands in a deleted file.
- SQLite replays a `-wal` into whatever file it lies beside. So opening a book writes the identity of
  the file and its `-wal` to `<id>.sqlite-opened` (`engine/src/book-files.ts`). When that `-wal` is
  still there and the file is another one, `Books` moves the `-wal` and `-shm` to
  `*.replaced-<time>` and logs it. Any other `-wal` belongs to the book and stays. Never delete one.
- Creating, opening and deleting a book file happen inside `whileLocked`, an exclusive lock between
  processes on `<id>.sqlite-opened.lock`. Look at a `-wal` only inside it: another process may
  already have made the one that is there. A lock not free within 10 s fails and says so.
- Start any write other than the switch to WAL with `BEGIN IMMEDIATE`, which waits for the lock. SQLite does
  not wait when a connection that already reads asks to write, because two that both wait would never end.
  The switch to WAL asks that way, so `openDatabase` waits for the lock itself (`switchToWal`), 10 s at
  most, and tries again.

## Undo records the reverse SQL of every write

Triggers write the reversing SQL of every write, after the SQLite documentation's undo/redo technique. Never
hand-write an inverse for an operation. reeve has many write paths, and an inverse for each would be large
and easy to get wrong.

**How it records**

- `undoTriggers` (`engine/src/db/open.ts`) makes insert, update and delete triggers on every table in
  `UNDONE_TABLES`. They write the reversing SQL into `undo_log` while `undo_state.active` is set. An open
  compares them with what the tables' current columns ask for and rebuilds them only when they differ.
- An open changes the schema in one `BEGIN IMMEDIATE` transaction: pending migrations and the
  triggers together. So another process never writes to a book that has only some of its triggers.
- Add a new table to `UNDONE_TABLES`, unless undo must not touch it (`seen_imports`,
  `left_out_lines`, the bank tables).
- When an account is deleted, rows of those tables that cascade away with it are recorded, as deletes only
  (`GOES_WITH_ITS_ACCOUNT` in `engine/src/db/open.ts`), so undo puts them back. A new table outside
  undo that cascades from `accounts` goes there too.
- Creating a book writes its settings and default categories without recording, so the first step
  cannot undo the book itself.

**Steps**

- Each write operation is one undo step. A new step clears the redo stack. Undo keeps 100 steps
  (`UNDO_DEPTH`). `undo` and `redo` are operations.
- Undo picks its step inside its own transaction, so two undos at once reverse two steps.
- Undo reverses rows, not intent: an operation that changes many rows is one step.

**Undoing only one's own step**

- A request may name who it writes for in an `X-Reeve-Caller` header of 1 to 200 characters
  (`contract/src/caller.ts`), on `/api` and on `/mcp`. It is a name, not a permission.
- `undo` with `by` reverses the latest step only when that caller's write took it. Otherwise it is an
  `InvalidRequest` that changes nothing, so an agent never undoes a person's work.
- `Books` remembers the names in memory only, with each open book (`engine/src/step-authors.ts`), by
  the last `undo_log.seq` of the step, which SQLite never hands out again.
- `undo` with `by` refuses what `Books` does not know: a write without a name, a write of another process or
  from before a restart, and a step undone and redone by someone else. `redo` takes a step of its own and
  belongs to who asked for it.
- The name is checked inside undo's own transaction, so a write that came first in the turn counts.

Enforced by: `packages/engine/test/properties/properties.test.ts` ("records undo for every table
but the bookkeeping"), `packages/engine/test/undo-by-caller.test.ts`, `packages/cli/test/caller.test.ts`

## One catalog generates every surface

Each operation is declared once, as data, in a `contract/src/catalog/<domain>.ts` file, and HTTP, MCP and the
CLI are generated from it. Written by hand, they would drift apart. `contract/src/catalog.ts` merges the files
into `catalog`.

- Public surfaces and generators read `catalog` itself. No flag leaves an operation out.
- An entry (`Operation` in `contract/src/operation.ts`) has a `description`, `readonly`, a flat
  `input` struct, its `success`, its `error` union, `http: { method, path }` and an optional `cli`.
  Each `:name` in the path is the input field `name`. The other fields are a `GET`'s query or the
  body.
- The generators are:
  - `operationsGroup` in `contract/src/api.ts` (HTTP)
  - `packages/mcp` (MCP tools)
  - `packages/cli/src/commands.ts` with `schema-flags.ts` (commands and flags)
  - `packages/cli/src/skill.ts` (the agent skill)
  - `scripts/routes.ts` (the browser's route table)
- Never write an endpoint, MCP tool, CLI command or skill line by hand. Only the CLI commands that
  are not operations (`serve`, `mcp`, `skills export`) and the endpoints `/api/health`,
  `/api/connection` and `/api/events` (`AppGroup`) are hand-written.

Enforced by: `pnpm typecheck` (`handlers` is checked against the catalog: a missing handler, or one
whose types differ from its entry, fails)

## Adding an operation

Declare the operation in the catalog, write its handler, then generate.

1. Add one entry to `contract/src/catalog/<domain>.ts`.
   - The input is one flat struct. A `book: BookField` field makes it run in a book. Use `inBook()`
     for its errors.
   - Give a `cli` entry when it makes sense on the command line. The CLI leaves out fields with no
     command-line form, such as arrays of structs, automatically. `cli({ file: true })` on such a field gives
     it a flag that names a JSON file (`packages/cli/test/json-files.test.ts`).
   - Declare `network: true` when the handler calls the network, and `opensOwnWrites: true` when it waits for
     something else, such as another program.
   - `readonly: true` means the operation leaves the book alone: it runs without the book's turn and
     without a transaction.
   - An operation that leaves the book alone but writes files on this computer is `readonly` with
     `writesFiles: true`. MCP tells agents that such a tool is not read-only. `export_book` is one: its
     `VACUUM INTO` cannot run in a transaction, and it has to work during a large import.
2. Add its handler in that domain's `engine/src/<domain>/handlers.ts`, typed with
   `DomainHandlers` (core domains: `engine/src/operations.ts`).
   - A book handler is a plain synchronous function `(book, input) => result`. The runner opens the
     book, runs a read directly and a write in one transaction (one undo step), and announces a
     write on the change feed.
   - Type its input `BookInput<"operation_name">` from `engine/src/handler.ts`: the catalog is the
     one place an input's fields are written. When a handler would only pass both on, use the function
     itself as the handler.
   - Change a row with `changeRow` (`engine/src/db/change.ts`). A field left `undefined` stays. With
     none given it writes nothing, so it takes no undo step.
   - Throw `invalid(message)` or `notFound(entity, id)` from `engine/src/book.ts` for the
     operation's failures. Anything else becomes a `StorageError`.
3. Run `pnpm catalog:generate`. It rewrites `contract/src/routes.gen.ts` and
   `.agents/skills/reeve/SKILL.md`. Without it the browser calls a stale path.
4. Show it in the website's demo, which offers every operation by itself. For a feature with data of its own, add some
   in `apps/landing/src/demo/data/fill.ts`. `fill.test.ts` beside it fails on a `list_` operation that is empty in the demo,
   unless `NOT_IN_THE_DEMO` gives the reason. An operation that needs this computer's files or programs answers that the
   demo cannot do that, and a new Node module or function needs a stand-in in `src/demo/node/`, or the demo's build fails.

## Errors go on the wire with their tag and fields

Every error is a `Schema.TaggedError` with its HTTP status: `BookNotFound` and `NotFound` 404,
`InvalidRequest` 400, `StorageError` 500. On the wire it is `{ "_tag", ...fields, "message" }`
(`wireError` adds the message). MCP tool errors carry the same body. A client branches on `_tag`, and
`@reeve/client` decodes the body back into the engine's tagged error.

The API is `effect/http-api`, defined in `@reeve/contract/api` under `/api`. One router serves it,
MCP at `/mcp` and the built web app, with OpenAPI at `/api/openapi.json`.

- A request that fails its schema is an `InvalidRequest`.
- An `/api` path with no endpoint is a JSON 404 `{ _tag: "RouteNotFound", message }`, never the web app.
- A body of a content type the route does not take is a 415 with an `InvalidRequest` body.
- Every 500 is a `StorageError` body that says what failed, and is logged with its request
  (`ReadableServerErrors` in `packages/server/src/failures.ts`). An answer the operation's schema
  cannot write is one too: the message names the field.
- A query `null` is an empty value (`?field=`), read back as null for a field that takes it.
- The typed client uses each schema's `Type` as the wire type, so keep domain schemas free of
  transforms.
- Pin `effect` to an exact version in every `package.json`: the HttpApi modules are unstable.

Enforced by: `packages/cli/test/server-failures.test.ts`

## The browser calls operations by name

The web app never repeats an operation's method, path or the split of its input, because the catalog already
says them.

- Call an operation in `apps/web` only through `ReeveClient` (`api/services/ReeveClient.ts`), the client the contract's `Api` gives. A read or a write is one line of `api/operations.ts`. Never fetch a route by hand, and never fetch in a component.
- Tag every read of a book with `BookData` (`api/book-data.ts`). A write names `invalidates: refreshesBook`.
- The change feed (`/api/events`) sends `{ book }` after each write and a `ping` every 25 s. `connection/`
  refreshes that book's queries, and every query after a reconnect. So a change from anywhere, undo from the
  CLI included, refreshes every view of that book and no other.

## The server has no authentication and listens on loopback only

reeve runs for one person on one computer, so there is no token, session or pairing.

- Bind to `127.0.0.1` only (`LOOPBACK` in `packages/server/src/index.ts`). Add no option that binds
  elsewhere, and no authentication.
- The server refuses a request whose `Host` is not a loopback address with a 403, against DNS
  rebinding.
- It refuses every request another website makes with a 403 (`OwnPagesOnly` in
  `packages/server/src/own-pages-only.ts`), whatever the path. A browser sends a `POST` with no body
  without asking first, so no preflight protects an operation that takes none.
  - An `Origin` has to be `http://` plus the request's `Host`. Another port of this computer is
    another website, and so is `null`.
  - An image, a script, a frame and a plain `GET` carry no `Origin`, so `Sec-Fetch-Site` decides:
    `cross-site` and `same-site` are refused. Only a link that opens a page of the app passes, never
    one into `/api` or `/mcp`.
  - A request with neither header passes: the CLI, the desktop app and MCP clients send none.
- A proxy in front of the server keeps the browser's `Host`, as the Vite dev server does.
- Add no CORS header and no allowed origin.
- `server.json` holds no secret.
- Another device reaches reeve only through Pi Roam, which signs people in and decides who may do what
  ([pi rules](pi.md)). The server itself stays local and without accounts: Pi's server calls it on
  loopback like any other program of this computer.

Enforced by: `packages/cli/test/server-host.test.ts`, `packages/cli/test/own-pages-only.test.ts`,
`packages/e2e/test/other-websites.e2e.ts`

## Clients find the server through server.json

A running server writes its address to `<home>/server.json`, and a client reads that file to decide where a
call runs. The CLI and the stdio MCP server can embed the engine or send each call to a running server.
SQLite keeps a book correct either way, but only the server announces changes on the feed the web app
listens to.

- `startServer` writes `<home>/server.json` (`{ url, pid, version }`, `ServerInfo`) once it
  listens, through a temporary file and a rename. On close it removes the file only if it still names
  this server.
- `version` is `VERSION` from `@reeve/engine`: the package version and a hash of the Node packages' sources
  (`engine/src/build.ts`). It is there to show and to diagnose with.
- `/api/health` also names the server's `contract`: `CONTRACT` from `@reeve/engine`, a hash of the
  sources and `package.json` of `@reeve/contract`. Everything a client and a server send each other
  is defined there, so a client refuses a server only when that differs. So the CLI and the MCP
  tools of a checkout keep working with an app started before a commit that left the contract alone.
- Put anything new that crosses the wire in the contract.
- The contract does not stop a process that opens a book itself. The book's migrations do.
- The desktop bundles get both at build time, as `REEVE_BUILD` and `REEVE_CONTRACT`.
- Only servers write `server.json`. A client never deletes it. The next server overwrites a stale
  one.
- `connect({ home })` in `@reeve/client` picks where each call runs:

| `server.json`                                                | The call                                                              |
| ------------------------------------------------------------ | --------------------------------------------------------------------- |
| absent, or names a pid that is not running                   | runs on the engine in this process                                    |
| names a running pid, and the connection to `url` is refused  | runs on the engine in this process                                    |
| `/api/health` answers with this contract and `operations`    | goes to the server over HTTP                                          |
| `/api/health` answers with this contract but no `operations` | runs on the engine in this process                                    |
| `/api/health` answers with another contract or none          | fails with `ServerMismatch`, which says to restart or stop the server |
| no answer within 2 s, or an answer reeve does not send       | fails with `ServerUnavailable`, which names the url and pid           |
| the file does not read as `ServerInfo`                       | fails with `StorageError` naming the file                             |

A dead pid or a refused connection proves no server is there. A server that hangs or has another
contract is still there, so the client reports it instead of writing behind it.

- A connection probes a server once per url and pid, then trusts it. A long-running `reeve mcp`
  follows a server that starts or stops.
- A call that omits `book` is sent with `~`. A path parameter that is empty, `.` or `..` is an
  `InvalidRequest` in both modes.
- Both modes give the same values and errors.
- `findServer(home)` is the same probe, for `reeve serve` (which refuses to start while a server
  answers) and the desktop app.
- The Vite dev server proxies `/api` to the server `server.json` names, unless `REEVE_API_PORT`
  pins it.

Enforced by: `packages/cli/test/which-server.test.ts`, `packages/cli/test/server-build.test.ts`

## Development has a home of its own

An installed reeve and a checkout that share a home stop each other: one server holds the home, and
a migration from the checkout locks the installed one out of the books.

- `pnpm dev` and `pnpm dev:web` use `<usual home>-dev` (`~/.config/reeve-dev`), or `REEVE_HOME` when
  it is set (`scripts/dev.ts`). While it has no books, they start with a copy of the real ones, without
  bank credentials and receipt photos. `pnpm dev:refresh` replaces them with a new copy.
- reeve run from its source never migrates a book in the usual home (`engine/src/checkout.ts`). It says
  to update the installed reeve first. `REEVE_UPDATE_BOOKS=1` lets it. The bundles may always migrate.

Enforced by: `tools/oxlint/test/dev-home.test.ts`, `packages/engine/test/backups.test.ts`

## One server runs per home

A server claims its home with a lock before it listens. Two servers started together would both pass the
`server.json` check, so that check is not enough.

- `startServer` calls `claimHome` (`packages/server/src/home-claim.ts`): an exclusive, no-wait transaction
  on `<home>/.server-lock`, held until the server closes.
- A second server throws `HomeTaken` (`code` `REEVE_HOME_TAKEN`).
- The OS releases the lock when its holder dies, even on SIGKILL, so a stale `server.json` never blocks the
  next server.

Enforced by: `packages/cli/test/server-home.test.ts`

## An input field the operation does not declare is an error

reeve refuses an input that has a field the operation does not declare. A struct drops such keys, so reeve
would silently ignore a field name an agent guessed and write wrong data that looks right.

- Every surface reads an input with `INPUT_PARSE_OPTIONS` (`contract/src/operation.ts`:
  `errors: "all"`, `onExcessProperty: "error"`). An undeclared key at any depth is an
  `InvalidRequest` naming its path, with every problem of the input at once.
- `runOperation` checks every input with `checkInput` before it runs. HTTP decodes path, query and
  body with the same options, MCP marks every tool `Tool.Strict`, the CLI's `schemaFlags` decodes
  with them, and `connect()`'s HTTP backend encodes with them.
- Never pass an output back as an input by spreading it: pick the input's fields
  (`import_transactions` takes `preview_import`'s rows without `index`, `categoryName`, `status`
  and `match`).
- Adding an input field is never breaking. Removing or renaming one is.

Enforced by: `packages/engine/test/inputs.test.ts`, `packages/cli/test/inputs.test.ts`

## Arithmetic runs in the engine, not in the browser

Put report, forecast and simulation arithmetic in an engine operation, or in a pure `@reeve/contract` module
the engine runs too. The page draws what the operation returns. Every surface (web, CLI, MCP, agents) reaches
the same operations, so agents cannot use arithmetic that only the browser runs.

- Departure from Actual: Actual builds the balance forecast and runs the Monte Carlo simulation in
  the browser. reeve's `balance_forecast_report` returns everything the page draws, and
  `monte_carlo_report` runs the simulation (`@reeve/contract/monte-carlo`) in the engine.
- Seed every simulation (`seed`, 1234 by default, as Actual), so a plan always gives the same
  result and tests are exact. Return typed arrays as plain arrays.
