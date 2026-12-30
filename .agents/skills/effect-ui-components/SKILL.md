---
name: effect-ui-components
description: Build, port or change UI in apps/web-next or packages/ui-next with Effect UI and the styled effect/ui/kit. Use for any page, pane, component, query, command, style or UI test of reeve's new web app, and for moving a React page to it.
---

# Effect UI in reeve

`apps/web-next` is the new web app and `packages/ui-next` its styled kit. There is no React, no store and no `async`. A component is a **Model**, **Messages**, an **update** that folds a Message into the next Model plus **Commands**, and a **view**. The plan is [docs/specs/effect-ui-migration.md](../../../docs/specs/effect-ui-migration.md). What a person sees is governed by [shell](../../../docs/rules/shell.md), [panes and alerts](../../../docs/rules/panes-and-alerts.md) and [look](../../../docs/rules/look.md).

**Payees (`apps/web-next/src/payees/`) is the reference page.** Read it before writing one, and copy its shape.

Framework guides: `node_modules/effect/ai-docs/src/90_ui/*/LLMS.md` (`01_basics`, then `03_headless`, `04_data`, `07_browser`, `08_routing`, `10_testing`, `11_kit`). Every export in `node_modules/effect/src/ui/**` has an example in its docs.

## 1. Where things go

```
apps/web-next/src/
  main.ts, App.ts, app-layer.ts   start, providers, and the layers every page shares
  routes.ts                       AppRoute: every address and its search parameters
  pages.ts                        which component draws each route, each loaded lazily
  components/                     shared pieces: table, facets, ranges, attention alerts
  testing/                        fixtures and fakes
  <slice>/
    queries/                      one file per read
    services/                     one file per write, and browser services
    components/                   PascalCase, one component per file
    *.ts                          plain rules in kebab case, tests beside them
packages/ui-next/src/             the styled kit, one file per control, plus styles.css
```

- Import across slices with `#` (`#shell/components/Page`), within a slice by relative path, and the kit by file (`@reeve/ui-next/button`).
- The app may import `effect`, `@reeve/contract` and `@reeve/ui-next`. It never imports `effect/ui/kit` or `lucide`: wrap the control in `packages/ui-next`, and add an icon to `packages/ui-next/src/icons.ts`.
- `packages/ui-next` knows nothing of books, routes or the server.
- Domain rules come from `@reeve/contract/rules`. Money and dates are shown with `money`, `day` and `parseMoney` from `#books/format`. Never rewrite them.

What already exists, so look before you build:

| Need                                     | Use                                                                                                                                    |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| The open book and its settings           | `reads: { book: OpenBook }`                                                                                                            |
| Header, rows, sorting, row menu, filters | `#components/table`, `#components/Facets`, `#components/facet-values`                                                                  |
| A toolbar that is not a `FilterBar`      | `TableToolbar`, `TableSearch`, `TableFilterActions`, `FilterChip` (`#components/table`)                                                |
| A phone's list of transactions           | `TransactionList` (`#register/components/transaction-list`)                                                                            |
| A transaction opened from a figure       | `RecordEditor` (`#register/components/RecordEditor`) with `recordEditorLayer`; a schedule: `ScheduleRecord` with `scheduleRecordLayer` |
| A pane's form                            | `PaneSection`, `PaneField`, `PaneFacts`, `Ident`, `PaneActions` (`#pane/form`)                                                         |
| Fetch from a bank, with its toasts       | the `FetchFromBank` command (`#accounts/services/FetchFromBank`)                                                                       |
| A date range and its presets             | `#components/RangeChoice`, `#components/insights`                                                                                      |
| "Needs attention" strips                 | `#components/attention`                                                                                                                |
| The account scope                        | `#accounts/scope` (`scopeAt`, `scopeInput`, `scopeSearch`, `rescoped`), `ScopeNote`                                                    |
| A payee's rules inside a pane            | `#rules/components/PayeeRules`, `#rules/sentence`, `#rules/draft`                                                                      |
| A transaction's rules inside a pane      | `#rules/components/TransactionRules`, with `transactionRulesLayer`                                                                     |
| The rule editor, on any page             | `#rules/components/RuleEditor`, with `ruleEditorLayer` from `#rules/layers`                                                            |
| Accounts, categories and payees by name  | `recordQueries`, `recordsOf` (`#rules/record-queries`), `namesOf`, `choicesOf`                                                         |
| Rows a person adds and removes in a form | `#components/keyed-rows`                                                                                                               |
| Money, or an amount edited in a cell     | `Money` and `AmountInput` in `#books/components`                                                                                       |
| Pick a category                          | `#categories/components/CategorySelect`                                                                                                |
| A note on a group, a month or an account | `#notes/components/NotesButton`                                                                                                        |
| The records behind a figure              | `FigureRecordsList` in `#figures/components/figure-records`; Budget's `BudgetPane`                                                     |
| Month names                              | `monthLabel` and `monthDays` (`#components/months`)                                                                                    |
| Go to an address                         | `AppRoute.X.href(…)` in a link, `goToRoute(route)` or `replaceWith(route)` in update                                                   |
| A toast                                  | `Notify.make({ title, type })`, `notifyFailure(problem)`                                                                               |
| A shortcut                               | a name in `KEYS` (`#keys/keys`), bound with `onKey(name, message)`                                                                     |
| A saved preference                       | a name in `PREFERENCE_KEYS`, `SavePreference`, `Preferences`                                                                           |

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
2. Export `XPageNoDeps`, then `XPage = XPageNoDeps.pipe(Component.provide(layer))`, where the layer merges the page's own queries and commands. A layer already in `app-layer.ts` is not listed again.
3. In `pages.ts`, replace the route's `waiting(…)` with a `Component.lazy(name, loadPart(() => import(…), (module) => module.XPage))`.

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

One operation, one file, one class. A read:

```ts
export class PayeeActivity extends UiHttpApi.QueryService<PayeeActivity>()("payees/PayeeActivity", {
  api: Api,
  client: ReeveClient,
  group: "operations",
  endpoint: "payee_activity",
  staleTime: FRESH,
  tags: [BookData],
}) {}
```

A write has no `staleTime` or `tags`, and `invalidates: refreshesBook`.

- Declare a read under `queries:` with its `args`. `inBook(book, query)` builds a read's input, `writeTo(book, payload)` a write's; an operation with an `id` in its address spells out `params`.
- The `BookData` tag is what makes a change from the CLI, an agent or undo appear by itself. A read of a book without it goes stale.
- Run a write with `$.run(X.make(input).pipe(Command.match({ onSuccess, onFailure })))`. Map both outcomes to Messages. A success that changes nothing here is `() => Component.noop`.
- A failure's Message holds `FailureSchema.fields` and is made with `describeFailure(problem)`, whose words are for a person; `notifyFailure` takes nothing else. In a pane send it to `FailedSave`; elsewhere run `notifyFailure(problem)`.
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

- View functions take options and Messages: `Button`, `Checkbox`, `Switch`, `TextInput`, `TextArea`, `LabeledField`, `Dialog`, `AlertDialog`, `BottomSheet`, `Menu`, `Popover`, `Tooltip`, `HelpCard`, `RadioGroup`, `Segments`, `Badge`, `Empty`, `ScrollArea`.
- Components keep their own open state and take `props` and `onEmit`: `ChoiceSelect` (a short list), `ChoicePicker` (a searchable list, answers a value or `null`), `Picker` (free text with suggestions), `ChoicesCombobox` (several, as chips), `DatePicker` (days as `yyyy-MM-dd`).

A `Menu`, `Dialog`, `Checkbox` or `RadioGroup` needs a `key` that is unique in its parent. Several Menus under one key share their state.

**The browser.** Focus, measuring and scrolling are mounts (`Mount.makeStream`, kept in `services/`). A key handler that must call `preventDefault` uses `answerKeys` (`#shell/services/listen`), because a Stream runs after the browser has already acted.

## 6. Styling

- Tailwind classes, carried over from the React component word for word. Tokens and fonts are `packages/ui/src/styles.css`; new CSS goes in `packages/ui-next/src/styles.css`, and only when a class cannot say it.
- Join conditional classes with `cn`. Write each class whole: Tailwind cannot see one built from pieces.
- Style state through the kit's attributes. They differ from Base UI's in places, so check the kit module's docs: `data-popup-open`, `data-open`, `data-closed`, `data-highlighted`, `data-selected`, `data-pressed`, `data-starting-style`, `data-ending-style`.
- Class lists that use `in-data-[slot=…]` need the same `data-slot` on the parent. Carry it over too.

## 7. Tests

- **Plain rules** (`payee-changes.test.ts`): most logic. No view.
- **Story** (`Pane.story.test.ts`): each transition of a component with real states.
- **Scene** (`PayeeEditor.scene.test.ts`): the view, a person's clicks, and what was run or sent. Give providers with `scene.shared(OpenBook, book).shared(Pane, pane)`, settle a command with `.resolve` or `.fail`, acknowledge a message with `.sent`, and acknowledge a mount with `.expectMount`.
- **Play** (`Connection.play.test.ts`, `packages/ui-next/test/controls.play.test.ts`): kit behaviour, real commands, time (`TestClock`). `#testing/refusing-server` is a server that refuses.
- Find elements by role and name. Test files sit beside the code in the app, and in `test/` in the kit.
- **The browser suite is the measure of parity:**

```sh
(cd apps/web-next && npx vite build)
REEVE_E2E_WEB_DIR=$PWD/apps/web-next/dist pnpm test:e2e <files>
```

A test changes only where it leans on React's own markup, never on what a person sees.

## 8. Porting a React page

1. Read the page in `apps/web/src`, everything it imports, its rules file and its browser tests. List every action, word, empty state, key, saved preference and search parameter.
2. Check section 1's table and `packages/ui-next/src` for what exists.
3. Add the reads and writes, one file each.
4. Move the plain logic into tested functions. `apps/web/src/lib` is often already framework-free: carry over the function and its tests.
5. Build the page with `Page` and `QueryBody`, then the pane with `definePane` and `PaneFrame`.
6. Swap the route in `pages.ts`. Remove a "not ported yet" placeholder that waited for this page.
7. Keep every accessible name, role, `data-testid` and address.
8. Run the browser tests that visit the page until they pass.
9. Compare it with the React app from the same scratch book at 1440x900 and 390x844, light and dark, with its menus, pane and empty state open. Look at the pictures.
10. `pnpm check:push`: no lint findings, type errors or Effect diagnostics, no comments and no suppressions.

To look at it, use a scratch home and free ports, never 4620 or 5620:

```sh
REEVE_HOME=$(mktemp -d) REEVE_PORT=<port> pnpm --filter @reeve/server dev
REEVE_API_PORT=<port> npx vite --port <web-port> --strictPort   # in apps/web-next
```

Purchases (receipts, products, item spending) is ported like any other page and hidden behind `FEATURES.purchases`: its addresses are in `routes.ts` and its destination in `nav.ts`, and `pageAt` shows "not found" while the flag is off. Its browser tests need a build with the flag on.

No library may need React, not even as a peer: `pnpm --filter @reeve/web-next why react` prints nothing, and the same for `@reeve/ui-next`.

## 9. Things that cost time

- `Command.match` that needs nothing on success returns `Component.noop`, not `undefined`.
- `$.send` and `$.run` chain: `$.send(Pane, …).run(command).emit(event)`. Return the last one.
- `Router.blocked` holds a navigation and `Router.Retry` lets it go on. Only `Pane` uses them.
- A Scene test fails when anything it started is left unsettled. Read the list in its message: it names the step to add.
- `h` has no SVG filter elements. The one filter, `#segments-goo`, is in `index.html`.
- `AsyncResult.all(h.queries)` is an empty success, because `h.queries` has no keys of its own: name each query, `AsyncResult.all({ page: h.queries.page, … })`.
- `init` has no `reads`: pass the book as a prop, or keep `null` in the Model and fall back in `view`.
- A menu that must not hide the page behind it, because the page is still arriving, takes `modal: false`.
- In a Story with queries, give `OpenBook` first, then `keepPending` or `loaded` each query, then the other providers.
- A definition used by more than one file goes in its own (`register-page.ts`), with its view fragments beside it (`register-body.ts`) and `make` in the page.
- `reads` with `onChange` runs when the shared value changes, not on the first value.
