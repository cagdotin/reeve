# Shell

The web app's frame and pages: the sidebar, the bars across the window's top and foot, the one
registry of pages, the `Page` component every page renders, the phone layout, Settings and Docs,
the launcher and the pickers. All of it lives in `apps/web/src`.

## One app, one set of routes; the phone layout is below `md`

The phone layout is the same app below Tailwind's `md` (768px). Below it the `Screen` provider's `phone`
(`shell/components/Screen.ts`) is true, and `max-md:` classes apply.

- Reflow with `max-md:` classes when a layout only rearranges.
- Switch a whole component on `reads.screen.phone` when the phone wants something else, as `BudgetMonths` does
  with `PhoneBudget`.
- Never add a route for the phone.
- Never change the layout at `md` and above for phone work.
- Check a screen at 390x844 and at desktop width, in light and dark.
- No page scrolls sideways at 390px. A table that cannot fold scrolls sideways inside a component
  through `ScrollArea`, never in a page's own file.
- Dragging categories in the budget grid is desktop only. A phone does everything else through the
  same row card.

Departure from Actual: Actual ships a separate mobile UI with its own routes. reeve keeps one set
of routes so a page cannot exist on one width and not the other.

Enforced by: `apps/web/src/shell/pages.test.ts` (which components read `Screen`: the register, Budget, Docs,
the pane and the target editor), `packages/e2e/test/page-looks.e2e.ts`
(nothing on a page is cut off, on a phone or a computer), `oxlint.config.ts` (a `*Page.ts` may not import `scroll-area`)

## The frame: a sidebar beside a rounded inset, a bar on top, a bar at the foot

`shell/components/Frame.ts` draws the window: a sidebar, the page beside it, a top bar and a foot bar.

- **The sidebar** (`shell/components/Sidebar.ts`) runs down the window's left. It holds the book's
  menu, then the destinations from `nav.ts` that have no `sidebar` flag (Home, Budget, Accounts, Purchases),
  and Steward only where a host has one ([pi rules](pi.md)).
  Settings opens from the book's menu.
- **It folds to a rail of icons** from the top bar's toggle or Cmd+B, and remembers that in the
  browser (`reeve:sidebar-collapsed`). A window under 1024px starts folded until a person chooses.
- **The sidebar has no accounts.** The Accounts pages' dropdown is the one list of accounts. It
  selects one, adds one, leads to bank connections and carries the bank link warning. Departure
  from Actual, which keeps accounts in its sidebar: one list instead of three copies.
- **The page is a rounded inset** on the `sidebar` color. It holds the one scroller and no header
  of its own.
- **The top bar** holds, from the left:
  1. the sidebar's toggle, search and the history buttons (this part keeps to the sidebar's width)
  2. the page's tabs and, for one open item, a chevron and its name
  3. the page's `context`
  4. at its end, the page's actions and, last, the account scope

  Folding the sidebar moves neither the toggle nor the inset's top.

- **The foot bar** (`shell/components/FootBar.ts`) holds Shortcuts and Docs as icons, with tooltips
  that name them and their key. The connection's state is on the right, always shown on a computer.
- **Back and Forward** follow the window's history from the top bar's buttons, the desktop app's
  History menu (Cmd+[ and Cmd+]) and, on a Mac, two fingers across the trackpad.
  - Electron has no swipe of its own, so `desktop/swipe.ts` reads one from wheel events. A browser has its
    own, so there the page adds none.
  - What scrolls sideways under the pointer takes the swipe first, and a floating layer is never swiped
    away.
  - Every way obeys `shell/stepping.ts`, so none leaves the app's own history.
- **What is one place is one history entry.** Stepping through Budget's months and changing a
  report's controls replace the entry, so one Back leaves the page.
- **The tabs stay when an item of a list opens** (a receipt, a product, a report), with its name after them. Its
  tab stays lit and leads back to the list as it was left, filters included; on the list itself the tab opens it plain.
- **No other breadcrumbs.** No trail of sections, which would repeat the sidebar, and no "All receipts" link, which
  would repeat the tab. An account has no name there: the account menu at the bar's end says it.
- **Drag regions turn off while a popup is open**, because Electron hands a drag region the
  clicks of whatever is drawn over it (`packages/ui/src/styles.css`).
- **A phone has neither bar nor sidebar.** A bar of Back, the pages and search runs along its foot
  (`shell/components/PageBar.ts`). The page's tabs stick to its top, the header's contents open
  the page, and the connection shows only when lost.

The `navigation` landmark "Pages" is the sidebar's on a computer and the foot bar's on a phone.

Enforced by: `packages/e2e/test/apps.e2e.ts` (sidebar order, folding, top bar, drag
regions, account dropdown, book menu), `packages/e2e/test/footer.e2e.ts`,
`packages/e2e/test/history-steps.e2e.ts`, `apps/web/src/desktop/swipe.test.ts`,
`apps/web/src/shell/shell.test.ts` (the destinations and their order)

## Four starts, one app

A component asks a service, and never asks where it runs. `main.ts` starts the app in a browser and in
the desktop app. `pi/mount.ts` starts it inside another app's page, as Pi does, and `demo.ts` in the website's demo. The starts differ only in
the services they give `App`: the router, `fetch`, preferences, the window
(`shell/services/Viewport.ts`), the look (`theme/services/Look.ts`), how a book is switched and the host
(`host/services/Host.ts`). What a host takes over (the theme, the search key, the steward) is
`HostFeatures`, read in the few places that show it.

- **Inside a host the window is reeve's box.** reeve lives in a shadow root and lays itself out by its
  own width, in code through `Screen` and in classes through a container query that the Pi build writes
  for every `sm:`, `md:` and `lg:`.
  - Size by `--window-height`, never by `svh`.
  - What the kit draws in the top layer (a dialog, a sheet, a toast) covers the window with `fixed-window`
    or keeps clear of `--window-right` and `--window-bottom`. Anything else may use `fixed inset-0`, which
    a host's box holds.
  - Dialogs cover reeve, not the host, and the host stays usable beside them.
- **A host may place something of its own in the sidebar's foot** (`onFoot` names the element). In Pi it is
  Pi's mark, the way Home, since reeve fills the window's top row as Coding does.
- **A host's page may refuse inline styles**, so set styles through the kit and `h`, never in markup. A
  diagram in the docs shows its source there, because Mermaid needs them.
- **Shortcuts act only while the focus is in reeve**, and Cmd+K is the host's.
- **The host's history is the history.** reeve says where it went (`onNavigate`), asks the host to step
  (`onGo`) and hears where the host went (`navigate`). A host's step asks about unsaved edits like any other.
- Find things from a node (`treeOf`, `focusedElement` in `@reeve/ui/tree`), not with `document.querySelector` or
  `document.activeElement`, which stop at a shadow root.
- `apps/web/pi/kit-in-shadow.ts` changes Effect's kit for the Pi build alone, where the kit looks for its
  parts in the document. It fails the build when a new version of the kit does not hold what it changes.

`pnpm --filter @reeve/web build:pi` writes the module into `apps/web/dist-pi`, with its types in `reeve.d.ts`.

Enforced by: `packages/e2e/test/pi.e2e.ts`, `apps/web/src/pi/*.test.ts`

## `shell/nav.ts` is the one registry of pages

Declare every destination and tab once, in `apps/web/src/shell/nav.ts`. The sidebar, the phone's
page bar, the foot bar, each page's tabs, the launcher and the findability test all read it.
`leadOf` tells the frame whether a path has tabs, which one is lit, and whether an item is open under it.

- A new page goes into `nav.ts` first.
- Never write a second list of pages in a component.

Enforced by: `apps/web/src/shell/shell.test.ts` (every address in it is a page, every key leads to one place),
`packages/e2e/test/findability.e2e.ts` (every page is reached by clicking from Home at
both widths, and found by search). The findability test only catches a page its own list names, so start
at the registry.

## Addresses are flat

A page's address names the page, not a section it sits in: `/budget`, `/accounts/$account`,
`/payees`, `/rules`, `/schedules`, `/reports/...`, `/settings/$section`, `/docs/$`. Old addresses
get no redirects, since nothing outside the app links to them. The HTTP API, CLI and MCP tools keep
their own names, which name domains.

The filters of the register, Receipts and Products live in the address, so another page can link to a filtered list.

## Every page renders `Page`

Every page renders through `Page` (`shell/components/Page.ts`). It gives the frame the page's `title`,
`actions` and `context`, and renders the one `<main>`. `ReportShell` is `Page` plus a report's controls.

- **No title block.** A page opens on its data. The title is the page's only `h1`. It shows beside
  the tabs when an item is open, and is there for screen readers only otherwise.
- **`width` is `column` or `window`, nothing else.** A page adds no padding around its content.
  - `column` holds the max width, the gutters and `@container`, so cards query the page without a wrapper.
  - `window` holds none of them. Budget, the Accounts tabs (Transactions, Payees, Rules, Schedules),
    Settings and Docs fill the window.
- **The gutter is `--page-gutter`**, set on the frame's page. Content of a `window` page that keeps
  to the gutter reads it.
- **Wait through `QueryBody`.** It shows the spinner only before the first value, so rows kept through a scope
  change or a refresh never turn into one. A page with two queries that matter gives it
  `AsyncResult.all({ first, second })`, each named.
- **A failure is a `PageAlert`**: "This could not be loaded" with no data, "This could not be
  refreshed" over kept rows.
- **Actions show in every state.** An action that needs the data is disabled with `!isLoaded(result)`. A
  menu that needs data to draw shows a disabled button of the same look until then.
- **State an action opens lives in the page's Model**, beside what its content reads.
- **`Page` takes no `className`, `phone`, `empty` or `toolbar` prop.** They would bring back per-page
  overrides.
- **`routes.ts` holds no title and no actions**, because both depend on what the page has read.

Enforced by: `apps/web/src/shell/pages.test.ts` (every page goes through `Page` or `ReportShell`, none draws
`main`), `oxlint.config.ts` (a `*Page.ts` imports neither the spinner nor `scroll-area`), `packages/e2e/test/page-looks*.e2e.ts` (exactly one `main`, same
content width, no padding on the wrappers around a `column` page's first content; it follows first children only), `packages/e2e/test/page.e2e.ts`

## A page has one scroller

Never give a page a scroller of its own. Everything right of the sidebar scrolls as one, in the frame's
own scroller, wherever the pointer is, with no scroll bars. Only overlays (dialogs, popups,
sheets) scroll themselves, and a wide table or code block scrolls sideways through `ScrollArea`.

What sticks uses `top-(--sticky-top)`, which clears a phone's tabs (0 elsewhere).

Enforced by: `packages/e2e/test/page-looks*.e2e.ts` (one scroller and no scroll bar on every page
at both widths), `packages/e2e/test/findability.e2e.ts` (the page scrolls under the header), `oxlint.config.ts` (no `scroll-area` in a `*Page.ts`)

## Settings and Docs replace the sidebar with their own list

Settings and Docs carry `sidebar: true` in `shell/nav.ts`. While open, their list takes the sidebar's
place: a box that filters the list, and the items. "Back to app", to the page they were opened from, is over the
list in Settings and in the top bar in Docs.
"Back to app" returns to that page's own history entry, so Back never leads into Settings again.
Settings' list cannot fold, so the toggle goes and Cmd+B does nothing. The list in Docs folds away whole.

- Settings opens on General: `/settings` redirects to `/settings/general`. Its sections are
  General (everything about the open book), Books (create and open books), Banks, Appearance and
  Agents.
- Each section of Settings opens with `SectionTitle`: a title, a line on where it stands, and an
  object resting on the rule below. A document opens with its title instead. These are the
  exceptions to "no title block", and neither is a heading. The `h1` is still `Page`'s.
- Docs opens on a front page that only offers the two paths. It fills the window: no sidebar and no tabs
  (`shell/layout.ts`). A click anywhere on a path's card opens it.
- Docs has the app's own top bar. The sidebar toggle, search, and back and forward are over the sidebar, where every
  page has them. "Back to app" and "Docs home" (`shell/components/DocsLead.ts`) start at the page's edge, and the tabs of
  the two paths follow them (`docs/doc-tabs.ts`). Never give a section a top bar of its own.
- The tabs of Docs come from `docs/contents.ts`, not `nav.ts`, because the rules and plans belong to Technical whatever
  their address says.
- The toggle and Cmd+B fold the list in Docs until the window reloads, apart from the app's own sidebar: a person who keeps that one
  folded still sees the list (`foldOf` in `shell/layout.ts`). The front page has nothing to fold, so it has no toggle. Nor has Docs in
  Pi, whose toggle is at the sidebar's foot and would fold away with it.
- The sidebar of Docs holds only the filter and the open path, as a tree (`shell/components/NavTree.ts`). The branch of the open
  document is open and the others are folded, until a person opens them. A branch is bold with a chevron, and its
  pages hang from a line under it.
  Split a branch that grows past about seven pages with `groups` in `contents.ts`.
- The filter in Docs looks through both paths, and names the path of each result.
- Never show one destination twice on a screen. A document that ends with its own "Next" list has no previous and next links.
- Groups in Settings are separated by a line, with no cards and no uppercase labels.
- A phone has no sidebar: Settings' sections are tabs. Docs has the same tabs as on a computer, and lists the open
  path in a sheet.

Enforced by: `packages/e2e/test/apps.e2e.ts` (Settings lays its list over the sidebar, filters,
cannot fold, leads back), `packages/e2e/test/docs.e2e.ts` (same pane as Settings, front page, top bar, folding, tabs, tree,
filter, phone sheet), `apps/web/src/shell/shell.test.ts` (front page, folding, tabs)

## The docs are built into the bundle

`docs/documents.ts` in the web app loads every file under `docs/` with Vite's `import.meta.glob`, and
`vite.config.ts` compiles them at build time with Effect UI's Markdown plugin. So no parser ships, and a packaged app, which has no repo, still has them. Links between documents stay in the
app, web addresses open outside, and a link to a file outside `docs/` is plain text. Mermaid loads
with the first diagram, so nothing else pays for its size. The same plugin checks the live parts that a document
names. [Docs rules](docs.md) say where a document goes, what it may hold and how it is written.

Enforced by: `apps/web/src/docs/doc-paths.test.ts`, `apps/web/src/docs/contents.test.ts`, `packages/e2e/test/docs.e2e.ts`

## The launcher is search and commands

The launcher is a modal dialog that finds pages and runs commands. It opens from the top bar's search
icon, the phone bar, `/` or Cmd+K. `launcher/components/Launcher.ts` draws it, and `launcher/actions.ts`
says what it holds.

- The top level stays short: Recent, Go to, Browse and Actions. Accounts, Dashboards, Reports,
  Documents, Books and Settings are pages to step into. Escape or Backspace steps back.
- A search from the top level reaches every page. A row that only opens a page is no result, and
  each result names the page it comes from.
- The last three picks stay in the browser (`reeve:launcher-recent`), for each viewer's own convenience.

Enforced by: `packages/e2e/test/apps.e2e.ts` (the launcher steps in, backs out, remembers),
`packages/e2e/test/findability.e2e.ts` (every page and report is a search away)

## Categories are edited in the budget grid

Categories have no page of their own, no drawer and no `/categories` address. The grid's first column is
the category list, and the header's New menu adds a category or a group at both widths.

- A row's options button, or on a phone its name, opens a card: name, description, how many rules
  name it, then edit, add, targets, hide or show, delete, and a group's note. Nothing depends on
  hover, so one component serves desktop, phone and keyboard. Income rows get the card too.
- Every category sits in a group, so adding one asks for its group.
- There is one folding, the budget's. Expand and collapse all sit in the budget's menu.
- A dropped row takes its figures with it and stays in its own section, expense or income.

Departure from Actual: Actual's budget table shows a context menu and has no descriptions.

Enforced by: `packages/e2e/test/apps.e2e.ts` (categories in the grid, dragging, phone card),
`apps/web/src/budget/budget-page.served.test.ts` (income card, collapse all)

## Pick a name from a list with the register's `Picker`

A value picked from a list of names (a category, a payee, an account) uses the register's picker
family:

- `ChoicePicker` (`@reeve/ui/picker`) for one id.
- `CategorySelect` (`categories/components/CategorySelect.ts`) for a category; it is a `ChoicePicker`. With `inherited`
  it says which category counts while none is picked, and how to go back to it.
- `ProductPicker` (`products/components/ProductPicker.ts`) for a receipt line's product; it is a `Picker`.
- `ChoicesCombobox` (`@reeve/ui/choices-combobox`) for several, as chips.
- A plain `ChoiceSelect` (`@reeve/ui/select`) only for a short fixed list.
