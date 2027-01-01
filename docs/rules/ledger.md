# Ledger

What a write to the ledger must preserve, and what the register adds up for an account.
[model.md](model.md) describes the model itself (postings, accounts, the register shape). The property
tests check the stated rules below after every step of random operation sequences. The rule numbers here
refer to the numbered table in [testing.md](../technical/testing.md#property-coverage).

## Rewriting postings continues the old ones

Each new posting takes the id, cleared and reconciled marks, memo and place of the old posting on
its account, on any side of the transaction. A reconciled posting goes on with the same account and
amount, or the write fails. A cleared mark and a memo stay until a write names them. `memo: null`
clears a memo.

Enforced by: `continuedPostings` in `packages/engine/src/ledger/postings.ts`,
`packages/engine/test/properties/properties.test.ts` (rules 3, 7)

## Postings are written in one module

`packages/engine/src/ledger/postings.ts` holds every write of the `postings` table. Call it, or add a
function there.

- A write that changes what a transaction sums to checks the balance. These are `insertTransaction`,
  `replacePostings`, and `absorbTransaction` for merges and transfers.
- A merge that moves no posting, because the kept copy has its own category, is not checked. A kept copy
  that is already out of balance stays so.
- A write that cannot change the sum (`markPosting`, `reconcileCleared`, `movePostings`) takes no amount and
  no transaction, so it checks nothing.
- Deleting a transaction takes all its postings with it.

Three writers do not use this module:

- Undo and redo replay rows of a state that was checked when it was written. They go through
  unbalanced states on the way, one row at a time.
- A restore copies a backup as it is, because refusing one could leave a person without a book.
  `check_book` names what does not balance in it. A backup with a row that names a missing row
  cannot be copied, so `restore_book` refuses it and says which.
- A migration is SQL. `pnpm check:rules` refuses one that writes postings until it is listed in
  `tools/oxlint/fence/postings-writes.ts`.

Enforced by: `ledger/one-postings-path` in `tools/oxlint/fence/oxlint-plugin-ledger.ts`,
`tools/oxlint/test/ledger-rule.test.ts`, `packages/engine/test/postings-path.test.ts`

## Saying a transaction again writes nothing

An edit that restates what the transaction says writes nothing and takes no undo step. That holds for an
amount, a category, a transfer account or split lines, from any side.

- An edit of a split's amount needs the lines given again only when the amount changes.
- A transaction with two postings on one account has no single register line, so a register edit of it from
  that account is refused. `postings` changes it.

Enforced by: `packages/engine/test/properties/register.test.ts`

## Rows of one day go in the order they were written

Order by day, `created_at`, then `rowid`, never by an id, which is random. Several transactions can share a
day and a millisecond, because an import or an agent writes them at once. Undo, redo, a backup and its restore
keep that order. An import's first row of a day is its oldest.

Enforced by: `packages/engine/test/same-millisecond.test.ts`

## A starting balance stays on Opening Balances until a person names a category

The register reads Opening Balances as a category nobody can pick, and the web app's editor shows it and
sends it back. A line may stay on a system account the transaction already posts on. No other write may name
one, so `create_transaction` and edits of other transactions refuse Opening Balances.

Departure from Actual: Actual books a starting balance to an income category, so it never meets this.

Enforced by: `packages/engine/test/properties/register.test.ts`

## A transfer's category lives on the off-budget posting

A transfer's category is set from the budget account's side, and stored on the off-budget posting.

- Naming one from the off-budget side is refused. A rule's category does not apply there: it writes nothing
  rather than refusing the transfer.
- From the budget side, naming the transfer it already is keeps the category. Only moving the transfer, naming
  a category, or giving postings or splits again changes it.
- A category needs a transaction that touches the budget. A transfer between two off-budget accounts cannot
  carry one. A row an older book already has stays readable and loses its category on its next register edit.

Enforced by: `packages/engine/test/properties/properties.test.ts` (rule 8)

## A category named in `create_transaction` stays

A rule fills the category only when it is left out, and learning sees the pick. Imports and
schedules still take what the rules say.

Enforced by: `packages/engine/test/properties/properties.test.ts` (rule 9)

## A rule never refuses a write

When the ledger cannot take what a rule makes of an entry's money, `addEntry` and `apply_rules` keep that
money as it was. The rest of what the rules did, such as a payee, stays. Rules know nothing of each other or of
the entry they meet, so this can happen: an amount that does not fit its splits, an account a transfer already
goes to, a reconciled posting.

- A rule never deletes a reconciled transaction.
- `apply_rules` lists what changed by the end of the run.
- Rules run on each side of a transfer, and the sides may disagree, as Actual's two transactions may.

Running `apply_rules` twice gives the same result as once only for rules that set fixed values on fields no
condition reads. `append-notes` and `prepend-notes` add on every run, as in Actual. A rule that feeds another's
condition may need a second run, because rules run once each in rank order.

Enforced by: `packages/engine/test/properties/properties.test.ts` (rule 10),
`packages/engine/test/properties/apply-rules.test.ts`

## A rule that splits leaves an existing split alone

A rule never splits a transaction that is already split. reeve's rule never saw the lines' categories, so a
second split would put them on Uncategorized and undo a split a person made.

Departure from Actual: its `execSplitActions` splits again.

Enforced by: `packages/engine/test/properties/apply-rules.test.ts`

## Deleting a reconciled transaction takes `confirmReconciled`

The engine refuses without it on every surface, so an agent must ask the person. The web app asks
in a dialog. Undo still reverses a confirmed delete.

Departure from Actual: its engine leaves this confirmation to its interface.

Enforced by: `deleteConfirmed` in `packages/engine/src/ledger/transactions.ts`,
`packages/engine/test/properties/properties.test.ts` (rule 3)

## A merge keeps both copies' agreements

`merge_transactions` keeps the categories and marks of both copies. It needs a shared account and amount.

Categories:

- An uncategorized kept copy takes the other's category, split or transfer.
- On an off-budget account the shared posting holds a transfer's category, so the kept copy takes that too,
  while the transfer crosses the budget.
- Between two copies of one transfer, an off-budget line of the kept copy without a category takes one from the
  dropped copy's lines on the same account and amount, if both copies touch the budget. The kept copy's own
  categories stay. A dropped category that a kept line already has is not counted again.

Marks:

- Marks the dropped copy had stay. So does a cleared mark on the line the kept copy gives up, when what it takes
  posts on that account.
- The kept copy takes a reconciled mark only on the posting of the shared amount.

A merge refuses to lose a reconciled posting. It refuses in two cases:

- Both copies are reconciled on the shared amount.
- The dropped copy has a reconciled posting elsewhere and the kept copy has its own category.

A confirmed delete is the way past it.

Enforced by: `packages/engine/test/properties/properties.test.ts` (rules 3, 12)

## What a book points at exists

Postings, transactions, budgets, notes, and rules' conditions and actions name only ids that exist.

- `create_rule`, `update_rule` and `create_payee_rename_rule` refuse an account, category, group or
  payee that is not there. `update_rule` still accepts a name the rule already had, so a rule from an
  older book stays editable. A rule naming a missing category is ignored when it runs.
- Deleting a category into another repoints its rules. Deleting it outright takes it out of them, as
  deleting a payee does. A deleted group takes the rules that need it.
- A transfer or journal entry cannot count against Uncategorized or any system account.
- Closing an account never deletes it, not even an empty one. Its rules, note, schedules, bank link and
  memory of seen lines stay, so undo and `reopen_account` bring all of it back. Departure from Actual,
  which deletes an empty account when it is closed.
- Only `delete_account` deletes an account, and only one with no posting on it (`empty` in
  `list_accounts`; a balance of 0 is not that).
  - It refuses an account that a rule, schedule, saved report or dashboard widget names, and changes none of
    them: dropping an account from a condition would widen it.
  - The account's note, its imported rows (left by a transaction that has since moved), its bank link and its
    memory of bank lines go with it. One undo brings them back.
- `set_note` needs an account, a category, a group or a budget month. Deleting a group takes its note.
- `delete_schedule` unlinks the transactions it posted. `move_budget` answers `NotFound` for a missing
  category.

A test that needs a rule naming something missing writes it to the file with `writeOlderRule` in
`packages/engine/test/helpers.ts`.

Enforced by: `packages/engine/test/properties/properties.test.ts` (rule 4),
`packages/engine/test/ledger-integrity.test.ts`, `packages/engine/test/found-by-properties/`

## Many categories go on in one write, which never learns

`categorize_transactions` takes pairs of a transaction and its category and writes all of them or none,
through the same edit as the register (`updateTransaction`). It is how an agent categorizes, so it makes and
changes no rule. A bulk edit by a person is different: it puts one category on a selection and learns from it.

- It refuses a split and a transfer instead of flattening the lines or losing the category. It also refuses a
  transaction named twice.
- A reconciled transaction takes a category as in every other edit. What is locked is the reconciled
  posting's amount and account, and a category stands on another posting.
- A category given here counts as evidence when a person's later edit learns for the same payee.

Enforced by: `packages/engine/test/categorize-transactions.test.ts`,
`packages/engine/test/properties/categorize.test.ts`

## Learning only touches rules for "payee is X"

Learning changes only a rule whose condition is "payee is X".

Departure from Actual: its learning also rewrites "payee is not X" rules, which would turn a rule for
every other payee into X's category.

Enforced by: `packages/engine/test/properties/properties.test.ts` (rule 13)

## An imported row keeps the transaction it matched

Importing a file a second time adds nothing and changes nothing, and overlapping statements keep every
purchase on a transaction of its own. A row looks for its transaction in this order (`matchRows`):

1. The one that holds its bank id.
2. The one an earlier import gave the same row. `imported_rows` keeps each imported row as the file wrote
   it (account, day, amount, payee, notes, bank id) with its transaction.
   - A row with an id finds only a row of its own id, or of the same reference (`R` and `R:<digest>`).
   - Alike rows take theirs in the order they were written.
   - A merge or a transfer carries the rows to the transaction it keeps, and a delete drops them.
   - Undo covers them, except when every row was a duplicate: then there is nothing to undo.
3. The closest one of the same amount within 7 days (`pairClosest`): the same payee before any other,
   then the days apart, then equal notes, then the first entered.

A row that finds its transaction in step 1 or 2 gets nothing from a rule, learned or not
([rules](rules-and-payees.md#a-match-is-not-a-firing)). A note or id that is new in the file still comes in.

**A fetch after a file.** A fetch also matches in step 3 what a file brought in from before the fetch's first
day: the bank often books a purchase a day or more after the day a file gives it. When neither the payee nor any
day of the line agrees with that row, the match stays. The sync then names it with its days and amount, as it
may hide a purchase (`bank/doubts.ts`).

**Two kinds of id.** A file's own id and the bank's id are never joined, also when day, amount and payee agree.
Whether they are one purchase depends on what was deleted, undone or edited before, and every rule tried for it
lost a real purchase in random sequences.

- A fetch adds the line, and names it when a row of its amount within 7 days holds only a file's id
  (`bank/doubts.ts`). A double can be merged, a lost purchase cannot be seen.
- In the other order, the preview marks a new row that has a line of the bank's beside it, of its amount within
  7 days and of any age, and the import's result names it. The row is still added.

**What step 3 leaves out.** Step 3 leaves out what is another purchase for sure.

- A row with an id never takes a transaction that holds, or once took, a line with another id.
- A row without one takes a transaction that an earlier row without an id took only on that row's day, which may
  be the same line in another format.
- Between the two kinds any day within 7 fits, once: a file and the bank often date a purchase differently.

A row never gives up its closest transaction so that more rows find one: losing a purchase silently is
worse than a duplicate the person can see.

Only a bank id can decide these cases:

- Which purchase an entry made by hand stands for. A row takes an open entry of its amount within 7 days,
  also when the entry's own purchase is on no statement yet. That purchase comes in as new later. If it
  never does (cash), the account is short by one. The preview marks such a row **Matches**.
- Whether a line that two files without ids date differently is one purchase. It comes in twice.
- Whether two alike lines of one day without ids are two purchases, when each file holds a different one of
  them.
- Which line of the bank is a file's row, when several of one amount are near and the days differ. A wrong
  pick shows up as a double later, or hides a purchase that only one of the two sources has. A fetch that
  adds a line beside such a pick says so (`bank/doubts.ts`).
- Which transaction a row belongs to when it was imported before `imported_rows` existed. Such a row has no
  record until its file is imported again. Until then only step 3 finds it.

Departures from Actual, which knows only steps 1 and 3 and matches in file order: there a new purchase can
take the transaction of last week's row, and importing a file again can add a row twice.

Enforced by: `packages/engine/test/properties/imports.test.ts`,
`packages/engine/test/found-by-properties/importing-a-file-again.test.ts`

## Property tests go through operations

A property test runs random sequences through `call(name, input)`, as every surface does, and checks the
stated rules after every step. The tests use `fast-check` and live in `packages/engine/test/properties/`.

- Setup and steps never read or write around an operation. A check may read tables. A direct write to set up
  state reaches states no person can reach, and the bugs worth finding sit in sequences of edits. Rule 10's copy
  of the book in another scratch home is the one exception.
- The clock is fixed, so a seed replays a failure exactly.
- A failure a run finds becomes an ordinary test, from the shortened sequence, in
  `packages/engine/test/found-by-properties/`.
- State a new ledger guarantee as a rule in `properties/rules.ts` and a row in
  [testing.md](../technical/testing.md), not only as an example test.
- Line coverage is not the target. The suite is measured by the known bugs it catches
  (`pnpm benchmark:properties`) and its mutation score.

## The register says where an account stands

`account_activity` (`packages/engine/src/ledger/account-activity.ts`) gives the figures shown with the
register. It covers an account, the budget or off-budget accounts, all of them, or the uncategorized queue. It
returns:

- month-end balances
- in and out by month
- the largest categories and payees
- a projection
- what needs tidying

It runs apart from `list_transactions`, so the table never waits for it. Keep its subqueries uncorrelated:
correlated, the same work is an order of magnitude slower.

- In and out count only category lines: income, spending and refunds, which enter or leave the book.
  Everything else is `transfers` or `opening`, so `in - out + transfers + opening` is always the
  balance's change. A transfer inside the scope cancels out. A transfer across the budget that names
  a category stays a transfer here, though the budget counts it.
- A transaction's category lines belong to the balance postings on the side their net faces, shared
  by amount. A journal entry's shares are rounded per group, and `transfers` takes up the cent.
- The sign is the register's everywhere: a debt is a negative balance, drawn below zero. A card's
  tiles say Charges, Refunds and Payments, since a payment is a transfer.
- A comparison needs a whole previous period. With part of one, any period would look like growth.
- The projection covers two months past this one, from `forecastBalances`, and holds schedules only.
  Missed occurrences stay out. A closed account's schedules count only on its own page.
- An attention check is real or absent. Uncategorized is not asked of off-budget accounts. Old
  uncleared means over 30 days. Reconciling is checked only for one account that has been reconciled
  before and has cleared rows since.
- The address param `check` (`uncategorized`, `stale`) holds what the Filter menu has no words for,
  and hides the running balance like any filter.
- The uncategorized view is a queue: how many wait, how old, how much. Its count is not a balance.
- The chart reaches every recorded month, so a far-future row is never left off.
- `update_transactions` takes `accountOf`, the account each id is seen from, so a selection across
  accounts is one operation and one undo step.

Enforced by: `packages/engine/test/account-activity.test.ts`
