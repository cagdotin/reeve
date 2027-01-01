---
name: effect-ui-components
description: Build or change UI in apps/web or packages/ui with Effect UI and the styled effect/ui/kit. Use for any page, pane, component, query, command, style or UI test of the web app or the kit.
---

# Effect UI in reeve

`apps/web` is the web app and `packages/ui` its styled kit. There is no store and no `async`. A component is a **Model**, **Messages**, an **update** that folds a Message into the next Model plus **Commands**, and a **view**. The plan is [docs/specs/effect-ui-migration.md](../../../docs/specs/effect-ui-migration.md). What a person sees is governed by [shell](../../../docs/rules/shell.md), [panes and alerts](../../../docs/rules/panes-and-alerts.md) and [look](../../../docs/rules/look.md).

**Payees (`apps/web/src/payees/`) is the reference page.** Read it before writing one, and copy its shape.

Framework guides: `node_modules/effect/ai-docs/src/90_ui/*/LLMS.md` (`01_basics`, then `03_headless`, `04_data`, `07_browser`, `08_routing`, `10_testing`, `11_kit`). Every export in `node_modules/effect/src/ui/**` has an example in its docs.

## 1. Where things go

```
apps/web/src/
  main.ts, pi/mount.ts, start.ts  the starts: in a browser or the desktop app, and in a host's page
  App.ts, app-layer.ts            providers, and the layers every page shares
  routes.ts                       AppRoute: every address and its search parameters
  pages.ts                        which component draws each route, each loaded lazily
  api/operations.ts               every read and write of the server, one line each
  components/                     shared pieces: table, facets, ranges, attention alerts
  testing/                        fixtures and fakes
  <slice>/
    queries/, services/           only what is not a plain operation: browser services, composed reads
    components/                   PascalCase, one component per file
    *.ts                          plain rules in kebab case, tests beside them
packages/ui/src/             the styled kit, one file per control, plus styles.css
```

- Import across slices with `#` (`#shell/components/Page`), within a slice by relative path, and the kit by file (`@reeve/ui/button`).
- The app may import `effect`, `@reeve/contract` and `@reeve/ui`. It never imports `effect/ui/kit` or `lucide`: wrap the control in `packages/ui`, and add an icon to `packages/ui/src/icons.ts`.
- `packages/ui` knows nothing of books, routes or the server.
- Domain rules come from `@reeve/contract/rules`. Money and dates are shown with `money`, `day` and `parseMoney` from `#books/format`. Never rewrite them.

What already exists, so look before you build:

| Need                                       | Use                                                                                                             |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------------- |
| The open book and its settings             | `reads: { book: OpenBook }`                                                                                     |
| Header, rows, sorting, row menu, filters   | `#components/table`, `#components/Facets`, `#components/facet-values`                                           |
| A toolbar that is not a `FilterBar`        | `TableToolbar`, `TableSearch`, `TableFilterActions`, `FilterChip` (`#components/table`)                         |
| A phone's list of transactions             | `TransactionList` (`#register/components/transaction-list`)                                                     |
| A transaction opened from a figure         | `RecordEditor` (`#register/components/RecordEditor`) with `InspectDeletion.layer`; a schedule: `ScheduleRecord` |
| A pane's form                              | `PaneSection`, `PaneField`, `PaneFacts`, `Ident`, `PaneActions` (`#pane/form`)                                  |
| Fetch from a bank, with its toasts         | `BankSync` (`#accounts/components/BankSync`), or the `FetchFromBank` command it runs                            |
| A date range and its presets               | `#components/RangeChoice`, `#components/insights`                                                               |
| Sort, search and filter the rows of a list | `#components/rows`: `sortRows`, `mentions`, `flags`, `among`, `named`, `facetGroups`, `passesFacets`            |
| A box: card, inset, placeholder, control   | `surfaceClass(look)` (`@reeve/ui/surface`)                                                                      |
| Something to press that is no `Button`     | `Pressable(h, look)` (`@reeve/ui/button`): `row`, `name`, `icon`, `bare`                                        |
| A field in a table's cell                  | `cellClass` (`@reeve/ui/input`), `cellSelectClass` (`@reeve/ui/select`)                                         |
| The rows of a dashboard widget             | `WidgetRows`, `WidgetRow` (`dashboards/components/widget-rows.ts`)                                              |
| A dashboard widget's preview               | `gallerySections` (`dashboards/gallery.ts`) lists it; give its spec an `add.about`                              |
| A dashboard card that asks one question    | `widget({ name, props, query, input, view })` in `dashboards/components/widget.ts`                              |
| "Needs attention" strips                   | `#components/attention`                                                                                         |
| The account scope                          | `#accounts/scope` (`scopeAt`, `scopeInput`, `scopeSearch`, `rescoped`), `ScopeNote`                             |
| A payee's rules inside a pane              | `#rules/components/PayeeRules`, `#rules/sentence`, `#rules/draft`                                               |
| A transaction's rules inside a pane        | `#rules/components/TransactionRules`                                                                            |
| The rule editor, on any page               | `#rules/components/RuleEditor`                                                                                  |
| Accounts, categories and payees by name    | `recordQueries`, `recordsOf` (`#rules/record-queries`), `namesOf`, `choicesOf`                                  |
| Rows a person adds and removes in a form   | `#components/keyed-rows`                                                                                        |
| Money, or an amount edited in a cell       | `Money` and `AmountInput` in `#books/components`                                                                |
| Pick a category                            | `#categories/components/CategorySelect`                                                                         |
| A note on a group, a month or an account   | `#notes/components/NotesButton`                                                                                 |
| The records behind a figure                | `FigureRecordsList` in `#figures/components/figure-records`; Budget's `BudgetPane`                              |
| Month names                                | `monthLabel` and `monthDays` (`#components/months`)                                                             |
| Go to an address                           | `AppRoute.X.href(…)` in a link, `goToRoute(route)` or `replaceWith(route)` in update                            |
| A toast                                    | `Notify.make({ title, type })`, `notifyFailure(problem)`                                                        |
| A shortcut                                 | a name in `KEYS` (`#keys/keys`), bound with `onKey(name, message)`                                              |
| A saved preference                         | a name in `PREFERENCE_KEYS`, `SavePreference`, `Preferences`                                                    |

## 2. A page

```ts
return Page(h, {
  title: "Payees",
  width: "window",
  context: null,
  actions: Button(h, { variant: "ghost", disabled: !isLoaded(overview) })
    .on("click", PayeesPageMessage.RequestedPane({ request: PayeeRequestSchema.Creating() }))
    .children(Icon(h, Plus), "New payee"),
  children: [
    QueryBody(h, overview, (data) => rows(h, data)),
    request === null ? null : paneContent(h, request, everyone),
  ],
});
```

- `Page` sends `title`, `context` and `actions` to the top bar and draws `children` in the one `main`. `width: "window"` is for tables that fill the window; leave it out for a centred column. A page never draws its own heading, tabs or scroller.
- `QueryBody` is the only loading and failure behaviour: a spinner before the first value, "This could not be loaded" with no value, "This could not be refreshed" above the kept rows. Never write another.
- An action is always shown, and disabled with `!isLoaded(result)` while its data is on its way.
- `PageAlert(h, { key, variant, title, … })` puts a strip at the top of the page, ordered by variant. It is the page's only alert.
- Settings and Docs replace the sidebar with `SidebarLayer`.

Wire it up:

1. `props: Schema.Struct({ route: AppRoute.subset(["Payees"]) })`. What the address says is read from `props.route`, never copied into the Model.
2. Export `XPage`. The app provides every operation. Only a page that needs a browser service or a composed read of its own exports `XPageNoDeps` and then `XPage = XPageNoDeps.pipe(Component.provide(layer))`.
3. In `pages.ts`, give the route a `lazyPart("XPage", () => import(…))`.

The frame uses `FrameSlots` (`SlotOutlet` and `InSlot`) to move a page's own elements into the bar. Only `Page`, `PageAlert`, `PaneFrame` and `SidebarLayer` fill a slot. A page never does.

## 3. The pane

One `Pane` provider owns what is open, unsaved changes, saving, and the question asked before leaving. An editor reports to it and holds only its own draft.

1. Name what the pane can show in the slice's `request.ts`: `definePane(RequestSchema)` over a `UiSchema.TaggedEnum`.
2. Open it from `update`: `$.send(Pane, payeePane.open(request))`. A second request is where closing goes back to, as from a payee's rule to the payee: `payeePane.open(rule, payee)`. A dialog that belongs to the page uses `openDialog`, so nothing takes the pane's place on screen.
   To come back to another request, pass it: with `open(request, back)` every way out returns to it, as a rule opened from a transaction does; with `openOver(request, beneath)` only finishing does (save, cancel, delete), and the cross and Escape close the pane.
3. Draw it: `payeePane.shown(h.reads.pane)` is the request or `null`. Put `opened` in the child's key, so opening again starts a new draft.
4. The editor draws `PaneFrame(h, { props: { title }, slots: { actions, body, footer } })`, with `PaneSection` and `PaneActions` from `#pane/form`.
5. The editor talks to the pane:

| When                                 | Do                                                                                      |
| ------------------------------------ | --------------------------------------------------------------------------------------- |
| The draft differs from what is saved | `reads.pane.report: (draft, props) => ({ dirty })`                                      |
| The guard asks for a save            | `reads.pane.onChange: ({ saveAsked }) => (saveAsked ? RequestedSave() : undefined)`     |
| A save starts, works or fails        | `$.send(Pane, PaneMessage.StartedSave())`, `SucceededSave()`, `FailedSave({ message })` |
| Cancel in the footer                 | `PaneMessage.CancelledEditor()`, which leaves without asking                            |
| Any other close                      | `PaneMessage.RequestedClose()`, which asks when there are changes                       |

Always answer `RequestedSave`: with nothing valid to save, send `FailedSave` with the reason. Never write a second guard. Navigation, the browser's Back, Escape, another row and the close button all go through this one.

A pane's request keeps the row it was opened with, so an edit survives the row leaving the list.

## 4. Reads and writes

One operation, one line in `#api/operations`:

```ts
export const PayeeActivity = read("payee_activity");
export const UpdatePayee = write("update_payee");
export const TryUpdatePayee = attempt("update_payee");
```

The endpoint's name gives the input, the answer and the errors, and `app-layer.ts` provides them all.

- `read` stays fresh for a while and refreshes with the book.
- `write` refreshes the book and says its own failure in a toast. It answers what the operation answers, or `Component.noop` when it was refused.
- `attempt` leaves the failure to the caller: `$.run` does not compile until `Command.match` has mapped it. Use it where the words belong beside a form, as in the pane.
- A read or write that must behave otherwise (`PreviewImport`, `ArrangeWidgets`, `ListBanks`) is a class of its own in its slice, with its own layer. `orToast` gives a composed one a toast.

- Declare a read under `queries:` with its `args`: `ofBook` when the book is all it takes, `allOfBook` for an empty query, `inBook(book, query)` otherwise. `writeTo(book, payload)` builds a write's input and `writeAt(book, id, payload)` that of a write with an `id` in its address.
- The `BookData` tag is what makes a change from the CLI, an agent or undo appear by itself. A read of a book without it goes stale.
- Run a write with `$.run(X.make(input).pipe(Command.asNoop))`, or with `Command.map(whenDone((done) => Message, () => Message))` to hear how it went; the second function, for a refusal, is optional.
- An attempt's failure is described with `describeFailure(problem)`, whose words are for a person. In a pane send it to `FailedSave`.
- `h.isRunning(X)` says a write is running, for a button's `loading`.
- Components never fetch. The contract and server are not edited to suit a page: say what is missing.

## 5. Components

- `update` does no I/O. Messages are past-tense facts: `ClickedMerge`, `UpdatedName`, `SucceededSave`.
- Keep a Model small and derive the rest in `view`. "No value" is `Schema.NullOr`.
- A piece with no state is a view function over `h`, taking Messages or functions that return them (`PayeeRow`). Use `Html.component` only for state, reads or commands.
- When a definition's `view` gets long, split it with `Definition.fragment`. When two updates share steps, use `Definition.update` for the type (`PayeeEditor`).
- What several components need is a provider with `shares`, read with `reads` and changed with `$.send`. Existing ones: `OpenBook`, `Connection`, `Trail`, `Overlays`, `Pane`, `Theme`, `Screen`.
- Every list row has a `.key(…)` from its id, never its position. Lint checks it.
- Logic a person could get wrong goes in a plain function beside the component (`save-plan.ts`, `merge-plan.ts`), so it can be tested without a view.

**Kit pieces** come in two forms:

- View functions take options and Messages: `Button`, `Checkbox`, `Switch`, `TextInput`, `TextArea`, `TextField` (a labelled `TextInput`), `LabeledField`, `Dialog` and `AlertDialog` (they draw their own Cancel; `leave` renames it, `null` drops it), `BottomSheet`, `Menu`, `ChoiceSelect` (a short list; `onPick` gets the value typed as in `items`), `ChoicesSelect` (several of a short list), `Popover`, `Tooltip`, `HelpCard`, `RadioGroup`, `Segments`, `Badge`, `Empty`, `ScrollArea`.
- Components keep their own open state and take `props` and `onEmit`: `ChoicePicker` (a searchable list, answers a value or `null`), `Picker` (free text with suggestions), `ChoicesCombobox` (several, as chips).

A `Menu`, `Dialog`, `Checkbox` or `RadioGroup` needs a `key` that is unique in the component that draws it. Elements between do not count, so a row's checkbox is `select-${row.id}`, never `select`. Two under one key share their state.

**The browser.** Focus, measuring and scrolling are mounts (`Mount.makeStream`, kept in `services/`). A key handler that must call `preventDefault` uses `answerKeys` (`#shell/services/listen`), because a Stream runs after the browser has already acted.

## 6. Styling

- Style with Tailwind classes. The tokens, the fonts and all CSS of its own are in `packages/ui/src/styles.css`; add CSS there, and only when a class cannot say it.
- Join conditional classes with `cn`. Write each class whole: Tailwind cannot see one built from pieces.
- Style state through the kit's attributes. Check the kit module's docs for which a part sets: `data-popup-open`, `data-open`, `data-closed`, `data-highlighted`, `data-selected`, `data-pressed`, `data-starting-style`, `data-ending-style`.
- Class lists that use `in-data-[slot=…]` need the same `data-slot` on the parent.

## 7. Tests

- **Plain rules** (`payee-changes.test.ts`): most logic. No view.
- **Story** (`Pane.story.test.ts`): each transition of a component with real states.
- **Scene** (`PayeeEditor.scene.test.ts`): the view, a person's clicks, and what was run or sent. Give providers with `scene.shared(OpenBook, book).shared(Pane, pane)`, settle a command with `.resolve` or `.fail`, acknowledge a message with `.sent`, and acknowledge a mount with `.expectMount`.
- **Play** (`Connection.play.test.ts`, `packages/ui/test/controls.play.test.ts`): kit behaviour, real commands, time (`TestClock`). `#testing/refusing-server` is a server that refuses.
- **Served** (`payees-page.served.test.ts`): the whole app over a real server and a new book, without a
  browser. For a form that saves, and figures the engine works out. [Testing](../../../docs/technical/testing.md) says what it cannot see.
- Find elements by role and name. Test files sit beside the code in the app, and in `test/` in the kit.
- **The browser suite is the last word:**

```sh
pnpm test:e2e <files>
```

It builds the app in development mode, so a repeated component key or an unsettled part fails there and not in
production, where it only misbehaves. A test finds things as a person does, by role and name.

## 8. A new page, in order

1. Read its rules file, and check section 1's table and `packages/ui/src` for what exists.
2. Add the reads and writes to `#api/operations`, and the plain logic as tested functions.
3. Build the page with `Page` and `QueryBody`, then the pane with `definePane` and `PaneFrame`.
4. Add its address to `routes.ts`, its component to `pages.ts` and its place to `shell/nav.ts`.
5. Give every control a role and a name, and write a browser test that uses them.
6. Look at it at 1440x900 and 390x844, light and dark, with its menus, pane and empty state open.
7. `pnpm check:affected`: no lint findings, type errors or Effect diagnostics, no comments and no suppressions.

To look at it, use a scratch home and free ports, never 4620 or 5620:

```sh
REEVE_HOME=$(mktemp -d) REEVE_PORT=<port> pnpm --filter @reeve/server dev
REEVE_API_PORT=<port> npx vite --port <web-port> --strictPort   # in apps/web
```

Purchases (receipts, products, item spending) is hidden behind `FEATURES.purchases`: its addresses are in `routes.ts` and its destination in `nav.ts`, and `pageAt` shows "not found" while the flag is off. Its browser tests need a build with the flag on.

No library may need React, not even as a peer: `pnpm check:rules` fails on one.

## 9. Things that cost time

- `Command.match` that needs nothing on success returns `Component.noop`, not `undefined`.
- `$.send` and `$.run` chain: `$.send(Pane, …).run(command).emit(event)`. Return the last one.
- `Router.blocked` holds a navigation and `Router.Retry` lets it go on. Only `Pane` uses them.
- A Scene test fails when anything it started is left unsettled. Read the list in its message: it names the step to add.
- The app may run in a shadow root: reach elements through the node a mount gets, `treeOf(node)` and `focusedElement()` (`@reeve/ui/tree`), not through `document`. Shell rules, "Three starts, one app".
- `h` has no SVG filter elements. The one filter, `#segments-goo`, is `shell/segments-goo.svg`, which `start.ts` puts beside the app.
- `AsyncResult.all(h.queries)` is an empty success, because `h.queries` has no keys of its own: name each query, `AsyncResult.all({ page: h.queries.page, … })`.
- `init` has no `reads`: pass the book as a prop, or keep `null` in the Model and fall back in `view`.
- A menu that must not hide the page behind it, because the page is still arriving, takes `modal: false`.
- In a Story with queries, give `OpenBook` first, then `keepPending` or `loaded` each query, then the other providers.
- A definition used by more than one file goes in its own (`register-page.ts`), with its view fragments beside it (`register-body.ts`) and `make` in the page.
- `reads` with `onChange` runs when the shared value changes, not on the first value.
