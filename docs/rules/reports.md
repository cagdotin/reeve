# Reports

Home holds two tabs. Dashboards shows named arrangements of widgets. Reports shows the report
library and every report.

- A built-in report is a starting point with usual settings.
- A saved report is a starting point that a person named.
- A widget is a copy of either, and lives on one dashboard.

Report figures open the exact transactions behind them, and a report can follow an account scope.

## Home has two tabs, and a report keeps them

Home's tabs are Dashboards (`/`, `/?dashboard=<id>`) and Reports (`/reports` and every
`/reports/<type>` under it). Budget and Accounts are peers of Home. Reports is not a destination of
its own.

An individual report keeps the tabs, followed by a link out and the report's name. The link always
leads to All reports, or on a widget's report to the widget's dashboard, by its name. Back leads to
wherever the report was opened from.

- `/` is always the book's default dashboard, and `/?dashboard=<id>` is any other, so a history entry
  keeps the dashboard it showed. An unknown id shows the default under an info alert.
- Home, `h` and the Dashboards tab carry the last dashboard shown in the address.
- The Reports tab, `r` and the launcher's Reports entry always open All reports. A tab that led to the
  last report did nothing on that report.
- A tab that returns to its last place says `resumes` in `shell/nav.ts`. `shell/trail.ts` remembers the
  place per window and book, in memory, so a launch or a reload starts on the default dashboard. Never
  make it a persisted preference.
- A report page goes through `ReportShell`, which is `Page` with the report's controls and the
  link out. A page under Reports that is not a `ReportShell` passes `ReportName` as its
  `context`.
- The bar's `context` slot holds the dashboard menu, or on a report the link and the report's name. A
  report has no menu of the other reports, because that menu hid the way out and repeated the list. The
  launcher jumps to another report.
- All reports lists the saved reports by name with their type, then the built-in reports in the
  library's groups. Opening one carries no filters.
- A saved report or a widget is renamed through a Rename action on its page.
- A book with no accounts shows its default dashboard under a "Start with an account" alert.
- Keep old addresses working: `/reports/library` redirects to `/reports`, `/reports?dashboard=`
  redirects to that dashboard, and custom-report links still open. A direct link opens its report with
  nothing to go back to.

Enforced by: `apps/web/src/shell/pages.test.ts` (`ReportShell` or `ReportName` on every
page under Reports), `apps/web/src/shell/shell.test.ts`, `packages/e2e/test/home-navigation.e2e.ts`,
`packages/e2e/test/dashboards.e2e.ts`

## A widget owns what it shows

Each widget holds all of its own state: its size, its title and look (Widget settings), its report
settings and its accounts. Nothing it shows is stored anywhere else. So one rule covers every way to
make a widget: adding makes a separate copy. A dashboard is a named arrangement of widgets.

Copies:

- Adding a built-in report starts from its usual settings and saves no report.
- Adding a saved report copies its settings and accounts, and copies its name as the title.
- Copying a widget or duplicating a dashboard copies each widget.
- No later change to the source reaches the copy, and no later change to the copy reaches the source.

Saving:

- A widget opens as its own report (`?widget=`). Save widget there writes its settings and, when it was
  renamed, its title. Save as new report makes a saved report and leaves the widget alone.
- A saved report exists only because a person named one. Adding, copying, resetting or removing a
  widget never creates or deletes one. Deleting a saved report leaves the widgets made from it, and
  the dialog says so.
- `add_widget` and `add_page_widget` take `reportId` (copy that report) or `settings`, never both.
  `update_widget` takes `settings`.
- The engine checks settings when they are given, not when a title or a size changes. So a widget that
  names an account that is gone can still be edited.
- Account balances, coming up, latest transactions and the other local widgets have settings without
  being reports.

The gallery:

- Add widget opens the gallery, a dialog with a tab per question. It opens on Your money. Saved reports,
  the last tab, holds every report the person named.
- Each widget is drawn as the dashboard draws it: the real component over the book's own data, in the
  settings and size it is added with (`size` in `widget-specs.ts`). Its name and a line on what it does
  stand below.
- A preview cannot be clicked or focused, and it reads nothing until it is near the screen.
- Picking a widget adds it, closes the gallery and scrolls to it.

Dashboards:

- Each completed layout change saves, with undo. A phone arranges widgets with move controls, not
  drag.
- Each book has a default dashboard. A new book starts with Today alone, an ordinary editable
  dashboard. A renamed or deleted Today is not recreated.

Stored data:

- `list_dashboard_pages` and the other list operations are pure reads. Initialization (Today, the
  default, converting old widget rows) runs once in one transaction behind the
  `homeInitializedVersion` setting. It clears the undo log when it converts old rows.
- Widgets used to link a saved report (`report_id`). The migration that dropped the link gave each
  widget the report's settings and shown name. It removed the reports that adding a widget had saved
  under an automatic name. A linked report that a person named stays.
- Opaque legacy widget configuration stays stored but is never a writable input. New structured
  inputs reject unknown nested fields.

Departure from Actual: Actual's built-in widgets hold their own settings too, but its custom reports
are linked, so editing one changes every dashboard. In reeve a custom report's widget is a copy like
any other.

Enforced by: `packages/engine/test/dashboard-persistence.test.ts`,
`packages/engine/test/widget-reports-migration.test.ts`,
`apps/web/src/dashboards/gallery.test.ts`, `packages/e2e/test/dashboards.e2e.ts`, `packages/e2e/test/dashboard-widgets.e2e.ts`,
`apps/web/src/dashboards/dashboards.served.test.ts`

## A report is set up the same for a page and for an agent

Never fill a report's default anywhere but in `contract/src/report-inputs.ts`. It turns a report's
settings into the input of its operation, defaults included. `scopeShown` (`contract/src/rules.ts`) says
which accounts the report covers. The pages, the widgets and the engine use both.

- `run_saved_report` runs a saved report or a widget by its id. It answers with its type, name, settings,
  accounts, the operation and input behind it, and that operation's own result.
- `run_saved_report` does not fit its answer to a screen. A Sankey keeps every node its settings allow,
  where a page folds the nodes its height has no room for. Monte Carlo is in today's money, as its page
  opens.
- A widget on Transactions or Payees runs over its own accounts, since no page says which it shows.

Enforced by: `packages/engine/test/run-saved-report.test.ts`

## Exploration lives in the address and never writes

A report page keeps its settings in its address as `explore`, and changing them writes nothing to the
book. `explore` is the whole settings object. It is present only while the settings differ from what is
saved: the widget's or the saved report's settings, or the built-in defaults when neither is shown.
Back, Forward and a reload show exactly what that entry showed.

The address already names the widget (`widget=`) or the report (`report=`, or `id=` on the custom
report) and the type (the path). So `explore` holds only settings and has no version number.

- Build a report page with `reportPage` (`reports/report-page.ts`) and `ReportShell`. A new report page
  needs nothing more.
- A control change replaces the history entry, so Back leaves the report rather than undoing a
  filter. Opening a report from a widget, All reports or the launcher pushes.
- `explore` must be an object. The page drops anything else, and the operations reject settings they
  do not know. It has no size limit.
- Only the Save menu writes:
  - Save widget or Save report writes the settings over what the page was opened from and touches nothing
    else, so it never asks first.
  - Save as new report makes an independent report with the shown settings and scope, and replaces the
    address with it.
  - Revert to saved and Reset to defaults drop `explore`.
  - Delete report is in the same menu for every saved report. A widget is removed on its dashboard.
- `findSource` (`reports/find-source.ts`) finds what an address names, for every report page.
- A `widget=`, `report=` or custom `id=` that the book does not hold shows the type's defaults (with any
  `explore`) under an info alert, and offers only Save as new report. A 404 is not retried.

Enforced by: `packages/e2e/test/exploration-history.e2e.ts`

## Scroll follows history

Back, Forward and Go restore the scroll position of the history entry they lead to. A push or replace to
a new place starts at the top. Another dashboard is a new place. The account pages stay one place.

`RememberScroll` (`shell/services/RememberScroll.ts`) records the scroller's position per history entry,
in memory for the window. It restores the position once the router renders. It retries each frame for up
to 4 s while queries fill the page, and stops as soon as the person scrolls. Positions do not survive a
reload, and a book switch reloads, so no position passes from one book to another.

Enforced by: `packages/e2e/test/exploration-history.e2e.ts`

## A figure opens exactly the transactions behind it

The list a figure opens always adds up to the figure. A drill-down is an engine operation beside its
report, built from the report's own line query. Each row carries `counted` (what it adds to the figure),
and `total` is their sum. The browser renders the list with `FigureRecordsList`
(`figures/components/figure-records.ts`) in the frame's pane, never in the register.

- A report without such an operation shows no record action. To add one, write its records
  operation returning `FigureRecords` and a button on the figure that opens them in the pane.
- `spending_transactions` lists one category's figure in one month under the report's filters:
  - A split counts only its lines in the category.
  - A transfer from a budget account to an off-budget one counts when it names the category.
  - Off-budget activity and opening balances do not count.
  - On Spending, a non-zero compare or compare-to cell opens it. The average and budgeted columns, the
    headline figures, the chart and the Spending widget have no record action.
- `budget_transactions` lists a category (with its subcategories) or a group, and reads the postings
  that `get_budget`'s activity sums:
  - The budget's spent and received cells and a group's total open it. A parent's cell lists its own and
    every subcategory's transactions.
  - Each transaction shows once, from its budget account's side.
  - The phone's category sheet links to the register instead, since the pane would open over a sheet.
- A row opens its transaction's editor in the same pane, with a way back to the list. The pane is
  not in history, so Back from the report closes it and keeps the exploration.
- Offer "Open in register" only when the register lists the same set: always from the budget, and
  from a report only when it has no filters. The register shows the transactions' own amounts, not
  the counted parts.
- An edit in the pane refetches the book's queries. The report keeps its data while it refetches.

Departure from Actual: Actual's custom report sends a click to the account register with filters,
which cannot express rule conditions or count only a split's lines in the category. reeve lists
the exact counted rows instead.

Enforced by: `packages/e2e/test/report-drill-down.e2e.ts`,
`packages/engine/test/budget-transactions.test.ts`, `packages/engine/test/report-scope.test.ts`

## A report can follow an account scope

These reports take `scope`, an `AccountScope` (`all`, `budgeted`, `offbudget` or `selected` ids):
`net_worth_report`, `cash_flow_report`, `spending_report`, `spending_transactions`,
`summary_report`, `calendar_report`, `run_custom_report`, `balance_forecast_report` and
`age_of_money_report`. The engine ANDs the scope outside the conditions (`reportFilters` in
`engine/src/reports/lines.ts`), so an `or` group cannot reach accounts outside it.

- A report keeps its own account rules inside the scope and never widens them:
  - Cash flow and spending cover budget accounts, so an off-budget scope shows nothing.
  - Net worth and the balance forecast intersect their accounts with the scope. A scoped forecast leaves
    out schedules without an account.
  - Age of money counts a transfer that crosses the scope's edge as it counts one that crosses an account
    condition.
  - Spending's budgeted figures stay book-wide.
- Selected ids that no longer exist match nothing. A scope whose accounts are all gone shows empty
  figures, never every account. Reports are reads, so they do not reject unknown ids.
- Budget-wide and plan-wide reports never follow a scope: budget analysis, Sankey, crossover,
  formula, Monte Carlo, a custom report with `balanceType: "Budgeted"`, and a tracking budget's
  forecast. `SCOPED_REPORTS` and `followsScope` in `contract/src/rules.ts` name them for the engine
  and the browser.
- Asking one of them to follow a scope is an `InvalidRequest`. So is changing a widget with a fixed or
  page scope to settings that stop following one.
- `run_custom_report` with `id` uses the saved report's scope unless the input gives one.
- A widget's scope is `effectiveScope`: its fixed scope, else the host page's scope, else its own
  report settings' accounts, else all accounts. A page's scope replaces the widget's own rather than
  intersecting it.
- Local widgets take no fixed scope, since they would not apply it. `validateConfig` refuses one.
- A widget with a fixed scope names it after its title ("Off-budget accounts · Fixed").
- A widget's report opens with the accounts the widget shows. A `scope=` in the address explores
  others. It is not `accounts=`, the register's account filter, since the router types every search
  together. The page says so in an info alert with Use saved accounts.
- Saving writes only settings, so it never changes the accounts. Save as new report keeps the scope
  shown.

Enforced by: `packages/engine/test/report-scope.test.ts`,
`packages/contract/test/report-scope.test.ts`, `packages/e2e/test/report-scope.e2e.ts`

## Transactions and Payees can hold a short stack of widgets

The engine keeps one optional widget stack per page and book, shared by every account.
`list_page_widgets`, `add_page_widget` and `move_page_widget` take a host, `transactions` or
`payees`. The input schema answers another host with an `InvalidRequest`. Adding page widgets to Rules
or Schedules needs a product decision first.

- A host is a `dashboard_pages` row with `host` set, created by the first add. Listing an absent
  host returns an empty stack and writes nothing. Dashboard operations refuse host rows.
- A host holds at most three (`PAGE_WIDGET_LIMIT`) report widgets of types that follow a scope.
  Each is a full-width row (`x = 0`, `width = 12`, `height = 1`) whose `y` is its position,
  renumbered `0..n-1` after every add, move and remove.
- `update_widget` changes a page widget's settings, title, presentation and fixed scope, and refuses
  layout. `update_widgets` refuses page widgets. `remove_widget` removes one.
- Its widgets follow the page's account scope. Whether the stack is
  expanded is per device, never book data.
- The web app does not render this stack yet. Transactions and Payees show records only. Keep
  balance, clearing and reconciliation facts there as operational content, not widgets.

Enforced by: `packages/engine/test/report-scope.test.ts` (page widgets)

## The account scope chooses what is shown, not what an edit changes

Editing a payee or rule from a scoped page changes it book-wide. Editors say so, and keep a
preview's scope apart from the rule's own account conditions.
