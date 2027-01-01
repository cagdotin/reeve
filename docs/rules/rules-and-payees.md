# Rules, payees and schedules

Transaction rules change transactions as they arrive. Payees and schedules depend on rules: a schedule is
stored on its rule. This file covers what saving a rule does to history, how learned and hand-written rules
work side by side, and what the Rules, Payees and Schedules pages promise.

## Saving a rule's category recategorizes what it matches

Saving a rule's category puts that category on every existing transaction the saved conditions match. This
applies to `create_rule`, and to an `update_rule` that gives the rule a category it did not name before (added,
or different). Nothing else about those transactions changes, and none of the rule's other actions run. People
use rules as their category mapping ("payee is Lidl → Groceries") and expect history to follow a correction.

**What counts as the rule's category.** It is `ruleCategory` in `contract/src/rules.ts`, shared by engine and
web app: the last `set` on `category`, naming a category outright.

- A template or formula, a clear (`null`), or a split (any action with `splitIndex` above 0) gives the rule no
  category.
- Changing only conditions, stage, the and/or join or other actions recategorizes nothing. Neither does
  turning a fixed category into a template. Turning a template into a fixed category does recategorize.

**Which transactions it reaches.** Matching is `matchingRows` with the conditions as saved, as `preview_rule`
and `apply_rules` use. The write goes through `applyActions`, `writeBack` and `updateTransaction`, the
`apply_rules` path.

- It overrides categories set by hand, which is its purpose.
- It reaches reconciled transactions, whose account posting keeps its id, amount and marks.
- It recategorizes non-transfer transactions on off-budget accounts.
- It does not count transactions that already carry the category, and it does not run other rules.
- It leaves these alone:
  - splits: their lines carry the categories, as `apply_rules` keeps them
  - transfers: rewriting one resets the other leg's marks, and the off-budget side refuses a category
  - transactions an applied receipt split
- The rules module reaches receipts only through `receipts/compatibility.ts`. `operations.ts` passes
  `receiptAppliedTransactions` to `create_rule`, `update_rule` and `preview_rule`, and `apply_rules` settles the
  receipts of the transactions it changed ([purchases rules](purchases.md)).

**How it is written and shown.**

- Saving and recategorizing is one SQLite transaction, one undo step and one feed change, in the
  handler, so every surface behaves the same. The result is the rule plus `recategorized` (ids).
- `recategorize: false` opts out, for callers setting up rules for future transactions only. Without it, undo
  would take the rule away with the categories. The web app's "Save and apply" passes it, since applying every
  action already sets the category.
- `preview_rule` with `category` answers `recategorizes`, counted over every account by the same
  code with nothing written. The rule editor shows "Saving will set Groceries on N existing
  transactions" (or "M existing transactions match. Saving will set Groceries on N of them"), and a
  toast after saving.
- "Save and apply" stays the only way to apply a rule's other actions (renames, notes, splits, computed
  categories) to history. Its tooltip says it applies all of them.

Departure from Actual: Actual only applies every action of a rule on request ("apply actions",
reeve's `apply_rules` with `rule`). That rewrites payees, notes and amounts too, which is too much
for correcting a mapping.

Enforced by: `packages/engine/test/rules-recategorize.test.ts`

## A rename lets the new payee's category rules fill in uncategorized transactions

After a rename, a merge, a saved rule that sets a payee, or "Save and apply", reeve gives the uncategorized
transactions involved the category today's rules give them, in the same undo step as the change. Rules run when a transaction arrives. So a
payee renamed later (Spar Dankt 4802 to Spar) would otherwise leave its transactions uncategorized, although
Spar's category rule now matches them.

The transactions involved depend on the change:

- After `update_payee` gives a new name: the payee's.
- After `merge_payees`: the target payee's.
- After saving a rule that sets a payee (`create_rule`, `update_rule`, `create_payee_rename_rule`): the ones the
  saved rule matches.
- After `apply_rules` with a rule or actions ("Save and apply"): the ones just applied to.

How it works:

- A saved rename rule renames nothing in history ("Save and apply" does). The rules run in memory, so a
  transaction it matches gets the category the renamed payee's rules give it while keeping its old payee.
- `pending_rule_categories` lists every uncategorized transaction today's rules would categorize.
  `apply_rule_categories` writes them in one undo step. The register shows the count as an info
  `PageAlert` with **Apply rules**.
- One helper does all of it (`engine/src/rules/pending.ts`). Every rule runs on the transaction as
  it is now (`runRules`, as on arrival), and only the category it ends on is written, with
  `learn: false`. Payee, notes and other actions are not written.
- It never changes a category set by hand. It writes only to transactions on budget accounts whose one other
  posting is Uncategorized, and leaves splits, transfers and off-budget accounts alone. Unlike saving a rule's
  category (above), this runs without the person asking about that rule, so it only fills gaps.

Departure from Actual: Actual runs no rules after a rename or merge; its register's "Run rules" on
selected transactions writes every action and overwrites categories.

Enforced by: `packages/engine/test/rules-after-rename.test.ts`,
`packages/e2e/test/pending-rules.e2e.ts`

## A category rule written by hand stops learning

Saving a rule that sets a category stops learning for the payees the rule names. `create_rule` and
`update_rule` call `stopLearning`: every payee in the rule's `payee is` or `payee is one of` conditions gets
`learnCategories = false`, in the same undo step. Turning the switch back on (`update_payee`) lets learning
change the rule again.

Otherwise learning would rewrite the person's rule. Learning (`updateCategoryRules`, as Actual's) rewrites a
`payee is X → set category` rule once 3 of the payee's latest 5 transactions share another category, and a rule a
person wrote has that shape.

- Do not route learning through `create_rule`/`update_rule`. Learned rules go through the store, not the
  handlers, so a learned rule never recategorizes history and never turns learning off.
- A rule saved from a "payees worth a rule" suggestion turns learning off too, since the person chose it.

Departure from Actual: Actual keeps learning on after a person writes the payee's category rule,
and its learner then rewrites that rule. reeve leaves it as written.

Enforced by: `packages/engine/test/rules.test.ts` ("learning categories")

## A match is not a firing

Every surface says a rule "matches", never that it ran, fired or changed something. reeve keeps no log of rules
running. A match is what the rule's conditions match today, and that can include transactions from before the
rule existed.

All matching over existing transactions uses `rowMatches`, the same code as `preview_rule`, including the split
lines rule. `rule_activity`, `transaction_rules` and the rule editor agree because they share it.

`Condition.eval` decides on one transaction, whether the rule runs or is counted (`conditionsHold`). Keep it the
only one: a special case beside it makes the page count what the rule does not do.

- `contains`, `doesNotContain` and `matches` on a payee, category, group or account read its name, as it
  is after the rules that ran before (`_names`). The first two ignore case. A pattern does not. Without
  a name none of them matches.
- "One of" and "not one of" an empty list match nothing, nor do tags without a tag. A transfer is not
  "category is nothing", as it takes no category.
- The page can still count one transaction where the rule did not act. The page looks at each side of a
  transfer and each line of a split, while a rule runs once on the entry as a whole.

Rules act on a bank line or a file's row when it first comes. When a fetch or a file brings one again, the
import writes nothing a rule gives on it (`asItCame` in `imports/reconcile.ts`). Otherwise a new rule, a
learned one or one that starts to match would change history without anybody asking. **Apply rules**
categorizes the older ones. A row that takes an entry made by hand for the first time does fill it in.

Departures from Actual:

- Actual looks for the text in the id when a rule runs and in the name when it shows what a rule matches, so
  such a rule never does what it shows.
- Actual's pages match `doesNotContain` without a payee.
- In Actual, a line or row that comes again fills in its uncategorized transaction from the rules of today.

Enforced by: `packages/engine/test/rule-activity.test.ts` ("agrees with preview_rule for every
kind of condition"), `packages/engine/test/rules-on-names.test.ts`,
`packages/engine/test/bank-sync.test.ts` ("rules on a payee's name"),
`packages/engine/test/found-by-properties/importing-a-file-again.test.ts`, `packages/e2e/test/rules.e2e.ts`

## The panels show the rules behind an item

`transaction_rules` works out what the rules did to a transaction by replaying today's rules on it as it
arrived (`runRules` with a hook that sees each rule that ran). It is an explanation, not a record: it shows what
today's rules do, and notes a rule appended show as appended again.

- An imported transaction starts from the bank's `imported_payee`, date and amount (`seen_imports`) with no
  category, transfer, split or schedule. One entered by hand starts as it is, minus its category.
- It lists each rule that changed something, in run order, with each change (from, to) and whether the
  transaction still carries it.
- `matching` lists rules whose conditions match the transaction as it is now.

What the panels show:

- The transaction panel shows "How it got here" and "Also matches now". **Add a rule** opens
  `payee is <payee> → set category <the picked category>` in the same panel. It asks about unsaved editor
  changes first, and saving or cancelling returns to the transaction.
- The payee panel lists the rules naming the payee (`list_rules` with `payee`). **Add a rule**
  opens `payee is <payee> → set category` with the category left blank. While the payee learns, the panel
  says adding a category rule turns learning off.

Departure from Actual: Actual has no view of the rules behind a single transaction.

Enforced by: `packages/engine/test/transaction-rules.test.ts`,
`packages/e2e/test/related-rules.e2e.ts`

## Payees keep their rules honest

Deleting a payee never leaves a rule that matches more than the person asked for, and a name belongs to one payee.

- Deleting a payee deletes the rules that need it: a `payee is X` condition means nothing once X is
  gone, and dropping only the condition would widen the rule. Undo brings payee and rules back.
  - A list of payees only loses X, and the rule goes when the list empties.
  - An action that sets X goes, and the rule with it when that was its last action.
- A payee a schedule's rule names cannot be deleted, completed schedules included: change the
  schedule's payee first.
- A name finds one payee whatever its case, in every alphabet (`payeeNamed`, the only lookup). A
  payee spelled exactly so wins, then the oldest one that differs only in case. Accents differ: ä
  is not a.
- Payees already doubled by case stay apart, each with its transactions, until the person merges
  them. Each can still be saved under its own name.
- `update_payee` refuses a name another payee has, ignoring case. An agent calls `merge_payees`.
  The page offers to merge.
- Payees have a `description`, as categories do.

Enforced by: `packages/engine/test/payees.test.ts`

## A schedule's rule keeps what the schedule owns

`update_rule` refuses changes to the parts of a rule that its schedule owns, for every client. Those are the
payee, account, amount and date conditions, the link-schedule action and the all-conditions join. Extra
conditions, actions and the stage stay editable, as Actual allows.

`loadSchedule` reads payee, account, amount and date from the rule's conditions, and only `update_schedule`
resets the next date when they change. `update_schedule` writes the rule itself.

The rule editor shows the owned parts read-only and points at Schedules. Duplicating the rule drops the link.

Enforced by: `update_rule` in `packages/engine/src/rules/handlers.ts`,
`packages/engine/test/rule-activity.test.ts`

## A stored rule or schedule reeve cannot read stops nothing else

reeve skips a stored rule or schedule it cannot read. It stays stored as it was, and it can be deleted. A backup
of Actual, another version of reeve or a bug can leave one in the book.

- `rules/store.ts` is the one place that decodes stored rules. Never read `rules.conditions` or
  `rules.actions` past it.
  - Whatever runs rules takes `loadRules`.
  - Whatever shows them takes `shownRule`.
  - Whatever looks for a name in them takes `readableItems`.
- `readableDate` in `schedules/recurrence.ts` does the same for a schedule's date. It reads a date that recurs in
  rules and schedules alike.
- A rule says what is wrong in `unreadable`, with what is stored. Its own conditions and actions are
  then empty. `list_rules` puts these last, `rule_activity` gives them apart, and the Rules page
  warns and offers to delete them. `runs` is true when reeve runs the rule but cannot show it.
- What a rule computes must fit the ledger. A template's amount is rounded to a whole cent. A
  template or formula that breaks, or gives no day or no countable amount, leaves the field as it
  was.
- A schedule says what is wrong in its own `unreadable`, and the Schedules page sets it apart and says why. With
  no date reeve can read it has no next date, and nothing posts it.
- `restore_book` names both kinds.
- An action whose value cannot be written (a day that is no day, a fraction of a cent) is refused
  when a rule is saved, and makes a stored rule unreadable.

Enforced by: `packages/engine/test/stored-never-fails.test.ts`,
`packages/engine/test/rule-values.test.ts`,
`packages/engine/test/rules-stored-shapes.test.ts`,
`packages/engine/test/schedules-stored-shapes.test.ts`

## Rules are read once per operation

An operation that runs rules on many rows calls `rulesToRun` once and passes the result to `runRules` or
`addEntry`. `rulesToRun` reads, compiles and ranks the rules, with what each row needs beside them. An import
reads them again only after a merge taught reeve a rule, so the lines after it follow that rule.

Enforced by: `packages/engine/test/large-writes.test.ts`

## The Rules page

`rule_activity` gives the page each rule, in run order, with:

- its matches in a range, per month over twelve months and over all time
- its last match
- what is wrong with it

It also gives the coverage and the payees most worth a rule. It loads the register rows once and indexes them by
payee, account, category and group, so only a rule with nothing to index scans.

The checks are:

- _conflict_: same conditions, any stage, two different plain categories.
- _duplicate_: same stage, same conditions in any order and text in any case, same actions in the same order. A
  schedule's rule is never a duplicate.
- _quiet_: no match in twelve months, leaving out a schedule's rule and rules that delete or change a field
  their conditions read.
- _disagrees_: most of its five latest categorized matches carry another category.
- _stale_: names a hidden category or group, a closed account or something deleted.
- _uncategorized payees_: two or more uncategorized transactions in twelve months that no category rule matches.

"Matches nothing in the range" is only a filter, since a yearly bill's rule is fine.

Not detected: conflicts between different conditions (a broad rule against a narrow one), which
would need a simulation of the stage order.

The rest of the page:

- Coverage leaves out transfers and opening balances. "Uncategorized" counts as the register's
  Uncategorized view does.
- A payee is worth a rule when it has three or more recent transactions no category-setting rule matches. One
  click opens the editor with the majority category, or none without a majority.
- Stage is order: the table runs in stage order under headings. A rule reads as If and Then
  columns that stack when narrow.
- Deleting confirms and says transactions stay as they are. A schedule's rule in the selection
  stays. "Save and apply" on a rule that deletes transactions asks again, naming how many.
- The editor keeps every field, operator and action. Actions it cannot edit (split amounts) stay as
  removable sentences.
- `preview_rule` also gives the number of distinct transactions matched, which the editor and the delete wording
  use. `total` counts register rows.
- "Open in register" appears only when the register's filters can say the same as the rule.
- Account-number suggestions show here as an info `PageAlert`; see [bank](bank.md).

Enforced by: `packages/engine/test/rule-activity.test.ts`, `packages/e2e/test/rules.e2e.ts`

## The Payees page

`payee_activity` gives the page each payee with:

- its transactions and spending since a day
- its last transaction
- its categories
- how many rules name it
- whether a schedule names it
- whether its plain category rules repeat

It also gives attention counts over the whole book, whatever the range. `list_payees` stays plain for the pickers.

- The page starts on the last month and loads one more month per button press. A payee with no
  transactions shows only under all time. Filtering and sorting run in the browser.
- A summary compares the range with as many days before it, over twelve months. Then come the open
  checks, top payees, and changes. The checks are gone when all pass, and the summary says "All clear".
- A price change counts only when the last two charges agree on an amount never charged before,
  within half of the one before.
- A payee is regular when used across five or more months, and quiet after 30 days and two and a half usual
  gaps.
- A duplicate here is a plain "payee is X → set category" rule setting the same category as
  another. Payees counts payees, Rules counts rules.
- The filters and column headers stick above the rows. The columns fold on the page's container
  width down to payee, transactions and last transaction, with the rest in the edit panel. The page does not use
  `WideTable`: a sticky header cannot sit inside a table that scrolls sideways.
- Look-alike merges and following imports on rename: see [bank](bank.md).

Enforced by: `packages/engine/test/payees.test.ts`, `apps/web/src/payees/payees-page.served.test.ts`,
`packages/e2e/test/payees.e2e.ts`

## The Schedules page

`schedule_activity` gives the page each schedule's open occurrences in a window, its expected amount, its cost per
month, and its recent charges and whether they differ. It also totals the next twelve months.

Dates come from `recurrence.ts`, status from `status.ts`, and prices from the payees page's `latestPriceChange`.
The projected balance comes from `forecast_balances` unchanged.

**Monthly cost.** A monthly cost is the rate while the schedule runs, not the next twelve months, which would make a
bill ending soon look cheap.

- Days and weeks always land (every two weeks is 26 a year). A month or year date that may not (the 31st, a leap
  day) counts the real dates of a 28-year cycle.
- One-offs, recurrences with no date left and schedules on closed accounts cost nothing a month.
- A range counts its middle.

**Charges.** A charge is a linked transaction, or an unlinked one of the same payee and account within two
days of a date and within half of the expected amount, with the recurrence stretched back before
the schedule. A near match is evidence, not a link: it does not change status.

**Checks.**

- _charged differently_: the payees price test with the expected amount as the price before. `isapprox` and
  `isbetween` also count three charges in a row outside it on one side.
- _gone quiet_: two or more dates since it began, the first at least 14 days ago, no charge after the last. Skips
  count, since reeve records none.
- _ending soon_: within 45 days.
- _no account_.

**The page.**

- The time view is plain HTML bars on one scale, in above and out below, with a segment per schedule
  at least 2px high. The balance is a strip under the days, not an overlay. Missed dates stay out of
  the view, as `forecast_balances` leaves them out.
- Find schedules is a card over `find_schedules`, leaving out candidates a schedule covers, loaded
  as its own query. Hiding a candidate is per book in browser storage (losing it only shows the
  candidate again).
- Skip is not offered on a one-off, nor Post without an account. Delete confirms and says the
  schedule and its rule go while transactions keep their `schedule_id`.
- The editor keeps and writes back every field: all three amount ops, patterns, weekend side, end
  modes, date match and notes.

Enforced by: `packages/engine/test/schedule-activity.test.ts`,
`apps/web/src/schedules/schedules-page.served.test.ts`, `packages/e2e/test/schedules.e2e.ts`
