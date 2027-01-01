# Shell

The web app's frame and pages: the sidebar, the bars across the window's top and foot, the one
registry of pages, the `Page` component every page renders, the phone layout, Settings and Docs,
the launcher and the pickers. All of it lives in `apps/web/src`.

## One app, one set of routes; the phone layout is below `md`

The phone layout is the same app below Tailwind's `md` (768px). The `Screen` provider's `phone` (`shell/components/Screen.ts`) is true below it, as `max-md:` classes are.

- Reflow with `max-md:` classes when a layout only rearranges.
- Switch a whole component on `reads.screen.phone` when the phone wants something else, as `BudgetMonths` does
  with `PhoneBudget`.
- Never add a route for the phone.
- Never change the layout at `md` and above for phone work.
- Check a screen at 390x844 and at desktop width, in light and dark.

No page scrolls sideways at 390px. A table that cannot fold scrolls sideways inside a component
through `ScrollArea`, never in a page's own file.

Dragging categories in the budget grid is desktop only; a phone does everything else through the
same row card.

Departure from Actual: Actual ships a separate mobile UI with its own routes. reeve keeps one set
of routes so a page cannot exist on one width and not the other.

Enforced by: `apps/web/src/shell/pages.test.ts` (which components read `Screen`: the register, Budget, Docs,
the pane and the target editor), `packages/e2e/test/page-looks.e2e.ts`
(nothing on a page is cut off, on a phone or a computer), `oxlint.config.ts` (a `*Page.ts` may not import `scroll-area`)

## The frame: a sidebar beside a rounded inset, a bar on top, a bar at the foot

`shell/components/Frame.ts` draws the window.

- **The sidebar** (`shell/components/Sidebar.ts`) runs down the window's left. It holds the book's
  menu, then the destinations from `nav.ts` that have no `sidebar` flag (Home, Budget, Accounts, Purchases),
  and Steward only where a host has one ([pi rules](pi.md)).
  Settings opens from the book's menu.
- **It folds to a rail of icons** from the top bar's toggle or Cmd+B, and remembers that in the
  browser (`reeve:sidebar-collapsed`). A window under 1024px starts folded until a person chooses.
- **The sidebar has no accounts.** The Accounts pages' dropdown is the one list of accounts: it
  selects one, adds one, leads to bank connections and carries the bank link warning. Departure
  from Actual, which keeps accounts in its sidebar: one list instead of three copies.
- **The page is a rounded inset** on the `sidebar` color, holding the one scroller and no header
  of its own.
- **The top bar** holds, from the left: the sidebar's toggle, search and the history buttons (this
  part keeps to the sidebar's width), then the page's tabs or back arrow and title, then the page's
  `context`, and at its end the page's actions and, last, the account scope. Folding the sidebar
  moves neither the toggle nor the inset's top.
- **The foot bar** (`shell/components/FootBar.ts`) holds Shortcuts and Docs as icons with tooltips
  naming them and their key, and the connection's state on the right, always shown on a computer.
- **Back and Forward** follow the window's history from the top bar's buttons, the desktop app's
  History menu (Cmd+[ and Cmd+]) and, on a Mac, two fingers across the trackpad. Electron has no
  swipe of its own, so `desktop/swipe.ts` reads one from wheel events; a browser has its own, so there
  the page adds none. What scrolls sideways under the pointer takes the swipe first, and a floating
  layer is never swiped away. Every way obeys `shell/stepping.ts`, so none leaves the app's own history.
- **What is one place is one history entry.** Stepping through Budget's months and changing a
  report's controls replace the entry, so one Back leaves the page.
- **No breadcrumbs.** Addresses are flat, so a trail would repeat what the sidebar marks.
- **Drag regions stand down while a popup is open**, because Electron hands a drag region the
  clicks of whatever is drawn over it (`packages/ui/src/styles.css`).
- **A phone has neither bar nor sidebar.** A bar of Back, the pages and search runs along its foot
  (`shell/components/PageBar.ts`), the page's tabs stick to its top, the header's contents open
  the page, and the connection shows only when lost.

The `navigation` landmark "Pages" is the sidebar's on a computer and the foot bar's on a phone.

Enforced by: `packages/e2e/test/apps.e2e.ts` (sidebar order, folding, top bar, drag
regions, account dropdown, book menu), `packages/e2e/test/footer.e2e.ts`,
`packages/e2e/test/history-steps.e2e.ts`, `apps/web/src/desktop/swipe.test.ts`,
`apps/web/src/shell/shell.test.ts` (the destinations and their order)

## Three starts, one app

`main.ts` starts the app in a browser and in the desktop app; `pi/mount.ts` starts it inside another
app's page, as Pi does. They differ only in the services they give `App`: the router, `fetch`, preferences,
the window (`shell/services/Viewport.ts`), the look (`theme/services/Look.ts`), how a book is switched and
the host (`host/services/Host.ts`). A component asks a service; it never asks where it runs. What a host
takes over (the theme, the search key, the steward) is `HostFeatures`, read in the few places that show it.

- **Inside a host the window is reeve's box.** reeve lives in a shadow root and lays itself out by its
  own width, in code through `Screen` and in classes through a container query that the Pi build writes
  for every `sm:`, `md:` and `lg:`. Size by `--window-height`, never by `svh`. What the kit draws in the top layer
  (a dialog, a sheet, a toast) covers the window with `fixed-window` or keeps clear of `--window-right` and
  `--window-bottom`; anything else may use `fixed inset-0`, which a host's box holds. Dialogs cover reeve,
  not the host, and the host stays usable beside them.
- **A host may place something of its own in the sidebar's foot** (`onFoot` names the element): in Pi it is Pi's
  mark, the way Home, since reeve fills the window's top row as Coding does.
- **A host's page may refuse inline styles**, so set styles through the kit and `h`, never in markup. A
  diagram in the docs shows its source there, because Mermaid needs them.
- **Shortcuts act only while the focus is in reeve**, and Cmd+K is the host's.
- **The host's history is the history.** reeve says where it went (`onNavigate`), asks the host to step
  (`onGo`) and hears where the host went (`navigate`). A host's step asks about unsaved edits like any other.
- Find things from a node (`treeOf`, `focusedElement` in `@reeve/ui/tree`), not with `document.querySelector` or
  `document.activeElement`, which stop at a shadow root.
- `apps/web/pi/kit-in-shadow.ts` changes Effect's kit for the Pi build alone, where it looks for its
  parts in the document. It fails the build when a new version of the kit does not hold what it changes.

`pnpm --filter @reeve/web build:pi` writes the module into `apps/web/dist-pi`, with its types in `reeve.d.ts`.

Enforced by: `packages/e2e/test/pi.e2e.ts`, `apps/web/src/pi/*.test.ts`

## `shell/nav.ts` is the one registry of pages

Every destination and tab is declared once in `apps/web/src/shell/nav.ts`. The sidebar, the phone's
page bar, the foot bar, each page's tabs, the launcher and the findability test all read it.
`leadOf` tells the frame whether a path shows its destination's tabs, a back arrow or nothing.

- A new page goes into `nav.ts` first.
- Never write a second list of pages in a component.

Enforced by: `apps/web/src/shell/shell.test.ts` (every address in it is a page, every key leads to one place),
`packages/e2e/test/findability.e2e.ts` (every page is reached by clicking from Home at
both widths, and found by search). It only catches a page its own list names, so start at the
registry.

## Addresses are flat

A page's address names the page, not a section it sits in: `/budget`, `/accounts/$account`,
`/payees`, `/rules`, `/schedules`, `/reports/...`, `/settings/$section`, `/docs/$`. Old addresses
get no redirects, since nothing outside the app links to them. The HTTP API, CLI and MCP tools keep
their own names, which name domains.

The filters of the register, Receipts and Products live in the address, so another page can link to a filtered list.

## Every page renders `Page`

`shell/components/Page.ts` gives the frame a page's `title`, `actions` and `context`, and renders the
one `<main>`. `ReportShell` is `Page` plus a report's controls.

- **No title block.** A page opens on its data. The title is the page's only `h1`: shown beside
  the back arrow, for screen readers under tabs.
- **`width` is `column` or `window`, nothing else.** `column` holds the max width, the gutters and
  `@container`, so cards query the page without a wrapper. `window` holds none: Budget, the
  Accounts tabs (Transactions, Payees, Rules, Schedules), Settings and Docs fill the window. A page adds no padding around its content.
- **The gutter is `--page-gutter`**, set on the frame's page. Content of a `window` page that keeps
  to the gutter reads it.
- **Wait through `QueryBody`.** It shows the spinner only before the first value, so rows kept through a scope
  change or a refresh never turn into one. A page with two queries that matter gives it
  `AsyncResult.all({ first, second })`, each named.
- **A failure is a `PageAlert`**: "This could not be loaded" with no data, "This could not be
  refreshed" over kept rows.
- **Actions show in every state.** An action that needs the data is disabled with `!isLoaded(result)`; a menu that needs data to draw shows a disabled button of
  the same look until then.
- **State an action opens lives in the page's Model**, beside what its content reads.
- Not a `className`, `phone`, `empty` or `toolbar` prop on `Page`: they would bring back per-page
  overrides. Not a title or actions kept in `routes.ts` either: both depend on what the page has read.

Enforced by: `apps/web/src/shell/pages.test.ts` (every page goes through `Page` or `ReportShell`, none draws
`main`), `oxlint.config.ts` (a `*Page.ts` imports neither the spinner nor `scroll-area`), `packages/e2e/test/page-looks*.e2e.ts` (exactly one `main`, same
content width, no padding on the wrappers around a `column` page's first content; it follows first children only), `packages/e2e/test/page.e2e.ts`

## A page has one scroller

Everything right of the sidebar scrolls as one, the frame's own scroller, wherever the pointer is,
with no scroll bars. Never give a page a scroller of its own. Only overlays (dialogs, popups,
sheets) scroll themselves, and a wide table or code block scrolls sideways through `ScrollArea`.

What sticks uses `top-(--sticky-top)`, which clears a phone's tabs (0 elsewhere).

Enforced by: `packages/e2e/test/page-looks*.e2e.ts` (one scroller and no scroll bar on every page
at both widths), `packages/e2e/test/findability.e2e.ts` (the page scrolls under the header), `oxlint.config.ts` (no `scroll-area` in a `*Page.ts`)

## Settings and Docs replace the sidebar with their own list

Settings and Docs carry `sidebar: true` in `shell/nav.ts`. While open, their list takes the sidebar's
place: "Back to app" to the page they were opened from, a box that filters the list, and the items.
"Back to app" returns to that page's own history entry, so Back never leads into Settings again.
The sidebar cannot fold there, so the toggle goes and Cmd+B does nothing.

- Settings opens on General: `/settings` redirects to `/settings/general`. Its sections are
  General (everything about the open book), Books (create and open books), Banks, Appearance and
  Agents.
- Each section or document opens with `SectionTitle`: a title, a line on where it stands, and an
  object resting on the rule below. It is the one exception to "no title block", and it is not a
  heading; the `h1` is still `Page`'s. A document's first heading is its title.
- Groups in Settings are separated by a line, with no cards and no uppercase labels.
- A phone has no sidebar: Settings' sections are tabs, and Docs lists its documents in a sheet.

Enforced by: `packages/e2e/test/apps.e2e.ts` (Settings lays its list over the sidebar, filters,
cannot fold, leads back), `packages/e2e/test/docs.e2e.ts` (same pane and title as Settings, phone
sheet)

## The docs are built into the bundle

`docs/documents.ts` in the web app loads every file under `docs/` with Vite's `import.meta.glob`, and
`vite.config.ts` compiles them at build time with Effect UI's Markdown plugin. So a new document appears by
itself, no parser ships, and a packaged app, which has no repo, still has them. Links between documents stay in the
app, web addresses open outside, and a link to a file outside `docs/` is plain text. Mermaid loads
with the first diagram, so nothing else pays for its size.

Enforced by: `apps/web/src/docs/doc-paths.test.ts`, `packages/e2e/test/docs.e2e.ts`

## The launcher is search and commands

`launcher/components/Launcher.ts` draws it and `launcher/actions.ts` says what it holds. It opens from the top bar's search icon, the phone bar, `/` or Cmd+K, as a modal
dialog.

- The top level stays short: Recent, Go to, Browse and Actions. Accounts, Dashboards, Reports,
  Documents, Books and Settings are pages to step into; Escape or Backspace steps back.
- A search from the top level reaches every page. A row that only opens a page is no result, and
  each result names the page it comes from.
- The last three picks stay in the browser (`reeve:launcher-recent`), a per-viewer convenience.

Enforced by: `packages/e2e/test/apps.e2e.ts` (the launcher steps in, backs out, remembers),
`packages/e2e/test/findability.e2e.ts` (every page and report is a search away)

## Categories are edited in the budget grid

There is no Categories page, drawer or `/categories` address. The grid's first column is the
category list, and the header's New menu adds a category or a group at both widths.

- A row's options button, or on a phone its name, opens a card: name, description, how many rules
  name it, then edit, add, targets, hide or show, delete, and a group's note. Nothing depends on
  hover, so one component serves desktop, phone and keyboard. Income rows get the card too.
- Every category sits in a group, so adding one asks for its group.
- There is one folding, the budget's; expand and collapse all sit in the budget's menu.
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
