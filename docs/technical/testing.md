# Testing

Every test belongs at the cheapest level that can see the break it is for. Most are ordinary tests of one
operation or one component. The ledger also has property tests, which try many random sequences of operations and check the same rules after each step.

Read the first four sections to add a test. The rest explains what the property tests cover, how reeve proves
that they can fail, and what runs at night. [Ledger rules](../rules/ledger.md) say why the ledger is tested this way.

## Where a test goes

| What can break                                                                                                | Where the test goes                                |
| ------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| A plain function                                                                                              | `*.test.ts` beside it                              |
| A component's states, forms, guards and the commands it sends                                                 | `*.story.test.ts` or `*.scene.test.ts` beside it   |
| A page with the menus, dialogs and panes it opens, its loading and failed states, or its queries against HTTP | `*.play.test.ts`                                   |
| A journey through a page that saves, or that the engine answers                                               | `*.served.test.ts` in the slice                    |
| What an operation does to the book                                                                            | The package's `test/`, through `call(name, input)` |
| A rule that must hold after any sequence of operations                                                        | `packages/engine/test/properties/`                 |
| Layout, focus, scrolling, dragging, history, live updates, and the main journeys through the app              | `packages/e2e`                                     |

A form that only saves, as in the General and Books settings, needs no end-to-end test.

Stories and scenes run in milliseconds. They have no layout, focus or scrolling.

:::More{title="Write a play test of a page"}

A scene does not draw child components. A play mounts them all over fake operations, as
`apps/web/src/schedules/components/SchedulesPage.play.test.ts` does.

- `apps/web/src/testing/page-setup.ts` has the providers, layers and host a page needs, over a server that
  refuses. Give it the operations the test answers.
- `apps/web/src/shell/page-states.play.test.ts` has a row for each main page that loads data. Add a new page to it.

:::

:::More{title="Write a served test of a journey"}

`apps/web/src/payees/payees-page.served.test.ts` is an example. `newBook` (`apps/web/src/testing/served-app.ts`)
makes a book on a real server and opens the whole app on it without a browser. The operations are real, and
`run` reads back what was stored.

- Seed the book before `open`. Opening again is a reload.
- Preferences are faked. They stay in memory, one set per book.
- An act waits for the requests it sent, not for delayed ones, such as the target editor's preview after 300 ms.
- There is no layout, no Escape for a dialog and no `localStorage`.
- It does not put an alert in its place on the page. Check that with `expectMount(FillSlot(…))`.
- The files share a worker (`isolate: false`), so leave no state in a module.

:::

:::More{title="Write a browser test"}

Before you assert that something is absent, wait for what shows that the data is there. An absence also holds on a
page that has not drawn yet.

Run a test in both themes only where it looks at the theme. The `page-looks*.e2e.ts` files read the words on every page,
in light and dark on a computer and in dark on a phone, and look for what is cut off. They skip `aria-hidden` and disabled text.

- A new page names, in `page-checks.ts`, what it shows once the book is seeded.
- For a state that no page opens in, `expectNothingCutOff` and `expectWordsReadIn` in `packages/e2e/test/looks.ts` do the same checks.

The tests run in Playwright's headless shell, at the revision that the pinned `playwright-core` expects. `mise run setup` and CI
install it with `pnpm browser:install`. Run that again when `playwright-core` changes. `REEVE_E2E_BROWSER` names another browser.
Without either, the tests use an installed Chromium, Chrome, Brave or Edge, which costs more CPU, and say so once. They never
download a browser (`packages/e2e/src/browser.ts`).

:::

## Run the tests

- While you work, run one file: `npx vitest run packages/engine/test/ledger-integrity.test.ts`.
- `pnpm test` runs every unit test and leaves the properties out.
- `npx vitest run --project properties` runs the properties at a fixed seed, so a run never fails by chance.
- `pnpm test:e2e` runs the browser tests, and `pnpm test:e2e pi-` only the ones for Pi.
- `pnpm check:push` runs what a push needs. It includes the properties when the engine, the contract or the suite differs from `origin/master`.

:::More{title="The size of each suite"}

Counted on 2027-01-01. Times move with what else the machine does, so read them as sizes.

| Suite      | Where                              | Run with                                          | Size                                       |
| ---------- | ---------------------------------- | ------------------------------------------------- | ------------------------------------------ |
| Unit       | `packages/*/test`, `apps/*/src`    | `pnpm test`                                       | 3,170 tests, 43 s, 205 s of CPU            |
| End-to-end | `packages/e2e/test/*.e2e.ts`       | `pnpm test:e2e`, 4 files at a time                | 198 tests, 18 of them skipped, about 3 min |
| Pi         | `apps/pi/test/*.e2e.ts`            | `pnpm test:e2e pi-`, part of `pnpm test:e2e`      | 11 tests in a real Pi server, about 1 min  |
| Property   | `packages/engine/test/properties/` | `pnpm check:push`, longer: `pnpm test:properties` | 75 runs, up to 40 steps each, 15 s         |
| Mutation   | `stryker.config.json`              | `pnpm test:mutation`, by hand                     | 4 files: 1,340 mutants, 84.10%             |

:::

## Add a property

There are two kinds. Pick by what the statement is about.

**A statement about one thing**, such as "importing a file again adds nothing", gets a file of its own in
`packages/engine/test/properties/`. `tracking.test.ts` is a short one to copy.

1. Draw the input with `fast-check`, and check it with `checkProperty` from `packages/engine/test/helpers.ts`.
2. To touch the engine, open a book with `openWorld` from `world.ts` and act on it through `world.call`.
3. Take the number of runs from `runsOr(<default>)` and the seed from `SEED`, both in `budget.ts`. Then the long runs reach your file too.

**A rule that holds after every operation** joins the numbered table under [property coverage](#property-coverage).

1. Write the check in `rules.ts`. It throws `RuleBroken` with the rule's number.
2. Call it in `run.ts`. `checkInvariants` runs after every random step that succeeds. `afterWrite` compares the book before and after a write.
3. If no step can break the rule yet, add the operation to `STEP_KINDS` in `steps.ts`.
4. Add the rule to the table.

Whichever kind you add, break the code on purpose and see the property fail. A property that has never failed proves nothing. After a change
to the steps, [run the benchmark again](#rerun-the-benchmark), because the same seed then draws other steps.

## Replay a failure

A failure prints the seed, the rule, the step and the shortened sequence. To replay it, pass that seed with at least as
many runs: `REEVE_PROPERTY_SEED=<seed> REEVE_PROPERTY_RUNS=<runs> npx vitest run packages/engine/test/properties`.

Then write the shortened sequence as an ordinary test in `packages/engine/test/found-by-properties/`. Replay the sequence,
not only the seed, before you call the bug fixed: a fix can change the path a seed takes and leave the bug in place.

:::More{title="Seeds, run counts and what a replay keeps the same"}

- The op suite runs 75 sequences by default.
- `pnpm test:properties` runs 2,000 at a random seed, and the files of
  [round trips and pure functions](#round-trips-and-pure-functions) at that count too.
- `REEVE_PROPERTY_RUNS` and `REEVE_PROPERTY_SEED` set either one. `random` is a seed.
- The printed sequence leaves out `SETUP` in `properties/steps.ts`, which runs first.
- Replay is exact. Only `Date` is faked, at 2026-06-15, and `crypto.randomUUID` numbers its ids. A test runs one
  sequence twice and compares each step's outcome and a hash of the final database.

:::

:::More{title="A seed that passed while its bug was still there"}

Long runs find what the default 75 runs do not. `REEVE_PROPERTY_SEED=734219 pnpm test:properties` broke rule 7 at run
1440 on `6d9675b`: a merge took a cleared mark off the line it replaced. The same seed then passed after the REE-58
fixes, though the bug was still there, because they changed the path the run takes. The shortened sequence still failed.

:::

## Property coverage

The op suite, `properties.test.ts`, draws sequences of operations. Each run starts a fresh book in a scratch home, runs a fixed setup
through operations, then random steps. The suite checks the rules after every random step.

It checks them after every setup step too, but only once per test file, not in each run. A setup step that is refused fails the run. A check may
read tables. Setup and steps never do.

The rules fall into a few groups: money always balances and always has a place in the budget, a refused operation changes
nothing, undo restores everything, marks and categories stay until a person changes them, and a bank line comes in once.
All fifteen hold.

:::More{title="The fifteen rules, and the check for each"}

| Rule                                                                                                                                                                                                                                                                   | Checked by (`properties/rules.ts`)                          | Status |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- | ------ |
| 1. Every transaction has 2+ postings and sums to zero.                                                                                                                                                                                                                 | `transactionsBalance`                                       | holds  |
| 2. For each month m of the budget's range, in an envelope budget: on-budget postings through m = To Budget(m) + hold(m) + expense category balances(m) + Uncategorized through m.                                                                                      | `everyCentHasAPlace`                                        | holds  |
| 3. A reconciled posting keeps its account and amount, until a delete with `confirmReconciled` or a merge that hands its mark to a posting of the same account and amount.                                                                                              | `reconciledPostingsStay`                                    | holds  |
| 4. Postings, transactions, budgets, notes, and rules' conditions and actions point at what exists.                                                                                                                                                                     | `referencesExist`                                           | holds  |
| 5. A refused operation changes nothing, undo's bookkeeping included.                                                                                                                                                                                                   | `refusalChangedNothing`                                     | holds  |
| 6. Undo restores the whole database, redo reapplies it. Each write is crossed both ways on the spot, and an undo or redo step must land on the state remembered for that depth of the undo stack.                                                                      | `restored`, and the `Timeline` in `properties/run.ts`       | holds  |
| 7. A cleared mark stays until a write names it, on every side of a transaction.                                                                                                                                                                                        | `clearedMarksStay`                                          | holds  |
| 8. A transfer's category stays while the transfer crosses the budget, from either side, until the budget side names another, the postings or splits are given again, or the category goes.                                                                             | `transferCategoriesStay`                                    | holds  |
| 9. A category named in `create_transaction` is the category it gets, whatever rules match.                                                                                                                                                                             | `pickedCategoryStays`                                       | holds  |
| 10. A rule never makes `create_transaction` or `import_transactions` fail: a refused one must also be refused on a copy of the book without its rules. A rule's own delete action may still refuse.                                                                    | `noRuleRefuses`                                             | holds  |
| 11. Rollover in a month is what the latest `set_carryover` at or before it said, off when none did, in every month, also past the budget's range.                                                                                                                      | `rolloverAsSaid`, with what was said kept in the `Timeline` | holds  |
| 12. A merge needs a shared account and amount. The kept copy keeps its counter postings, or takes the dropped copy's when it is uncategorized, and the shared posting stays cleared if either was. A kept transfer can take categories it lacks from the dropped copy. | `mergeKeepsBothCopies`                                      | holds  |
| 13. A write about a transaction changes only rules for "payee is X" that set a category, which learning owns.                                                                                                                                                          | `onlyLearningRewritesRules`                                 | holds  |
| 14. A bank line taken once and then deleted or undone stays out of every later fetch.                                                                                                                                                                                  | `deletedLinesStayOut`, in `properties/bank.test.ts`         | holds  |
| 15. Fetching an account again changes nothing.                                                                                                                                                                                                                         | `secondFetchChangedNothing`, in `properties/bank.test.ts`   | holds  |

Rule 4 also refuses a posting whose category is a system account.

:::

:::More{title="What the rules leave out"}

The dump for rules 5 and 6 is every table, rowids included. Rule 6 leaves out `undo_log` and `undo_state`, which
undoing has to change, and the tables undo must not touch: `seen_imports`, `bank_connections` and `bank_links`
([bank rules](../rules/bank.md)). A separate test checks that every other table but `__migrations` has undo triggers,
covering tables no step writes.

One write changes the book without an undo step: an import or a fetch of only duplicates files its rows in
`imported_rows`. Rule 6 allows that and nothing else, and expects each filed row wherever undo or redo leaves its
transaction and account.

Rule 2 does not cover a tracking budget, which has no To Budget to compare. No step switches the budget type.

Rule 10 is the one check that writes around an operation. It does so on a copy of the file, in another scratch home, so
the book under test never sees it.

Separately, an operation may refuse with `InvalidRequest` or `NotFound`, but any other failure, `StorageError` included,
fails the run. `StorageError` means a handler hit something it did not expect.

:::

:::More{title="How rules 1 to 6 were proven able to fail"}

Each was broken in the code on purpose. Rules 7 to 13 are proven by the bugs they catch.

| Rule | Break                                                                                       |
| ---- | ------------------------------------------------------------------------------------------- |
| 1    | `checkPostings` skips the balance check; separately, allows fewer than two postings         |
| 2    | `computeBudget` forgets last month's overspending; the view drops transfers in from income  |
| 3    | `deleteConfirmed` ignores `confirmReconciled`; `continuedPostings` lets a reconciled change |
| 4    | deleting a category or a payee leaves its rules alone                                       |
| 5    | `inTransaction` commits on failure                                                          |
| 6    | `UNDONE_TABLES` loses a table; statements reverse in the wrong order; undo records no redo  |

:::

:::More{title="Bank fetches, and the proof of rule 14"}

`properties/bank.test.ts` draws fetches in a file of its own, so the op suite's draws and the table of known bugs do not
move with it. It links the setup's Checking and its empty account to the fake bank. It remembers for itself which
lines a fetch brought in: reading `seen_imports` for that would pass a book that never writes it.

A test on the frozen clock sets the fake bank's `validUntil`. Without that the consent has ended, every fetch is refused
and the rules hold over nothing. The file fails when the bank does not answer. At the default number of runs or more, it also fails when no
fetch had a deleted line to leave out.

Two faults in `imports/reconcile.ts` prove rule 14: a deleted line comes back, and `seen_imports` is never written. At
25 runs the file caught the first on 31 of 31 seeds and the second on 24 of 24, within 9 runs each time. The generator
it replaced, `bank-sync-converges.test.ts`, caught each on 44 of 80 seeds and ran 8 of them. The file took about
3.5 s, where the generator took 2.5 to 3 s (two to three runs each, a busy machine).

:::

## Round trips and pure functions

The other files in `packages/engine/test/properties/` draw one thing and check one statement about it. Examples are that
a second import of the same file adds nothing, that a backup restores every row, and that `allocate` hands out exactly
the total. The ones that touch the engine go through operations on a fresh scratch book.
[Ledger rules](../rules/ledger.md) say what they changed.

:::More{title="What each file checks"}

| File                     | Runs    | What holds                                                                                                                                                                                                                                                                                                                                                                                                |
| ------------------------ | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `receipts.test.ts`       | 600; 25 | `allocate` hands out exactly the total in whole cents, each share within a cent of its exact part. `lineAmount` is the product of two decimals, rounded half away from zero, midpoints included. A receipt's difference is what an adjustment needs. A split plan places every cent and reads back as applied, through `apply_receipt_to_transaction` as well.                                            |
| `register.test.ts`       | 20      | An entry reads back as entered, in its postings and its row. Restating what a transaction says changes no posting from any side, starting balances, splits and transfers included. A new amount on one line moves its two postings and nothing else.                                                                                                                                                      |
| `imports.test.ts`        | 20      | A second import of the same file adds nothing and changes nothing, for CSV, OFX, QIF, CAMT and rows, with or without bank ids, with rules that rename, categorize, add notes, delete or move to another account, and with rows of two payees that compete for transactions with and without payee and notes. A file that reuses a bank id merges into its first row, so for it only "adds nothing" holds. |
| `imports.test.ts`        | 20      | Statements cut from one history of purchases, overlapping and in any order, without bank ids, or with them and cut between alike lines of a day, beside transactions entered by hand: a purchase finds the transaction it had, no two share one, a row is added only when no open entry of its amount lies within 7 days, and the balance is every purchase shown plus every entry no row took.           |
| `imports.test.ts`        | 12; 3   | An account's CSV imported into an empty account gives the same money on the same days. Imported back into its own account, a CSV without splits adds nothing. A book's backup restores every row and reads the same through operations.                                                                                                                                                                   |
| `compute-budget.test.ts` | 300     | Envelope: every cent has a place; assigning, moving, spending, income, rollover, an overspent rollover and a hold each move what they should and nothing else; a group is the sum of its categories. Tracking: saved is income plus spending; without rollover a month stands alone; with it a balance is all that was given and spent; a hold means nothing.                                             |
| `tracking.test.ts`       | 15      | In a tracking book, through operations, saved in a month plus Uncategorized is what the budget accounts gained.                                                                                                                                                                                                                                                                                           |
| `apply-rules.test.ts`    | 20      | Twice is once for rules that set fixed values on fields no condition reads, splitting rules included. When reeve learned a rule that reads the payee one of them sets, the third run is the second. A rule never makes it refuse, whatever it does to the money.                                                                                                                                          |
| `categorize.test.ts`     | 75      | `categorize_transactions` between entries, edits, reconciling, deleted categories, undo and redo keeps rules 1 to 13, and makes or changes no learned rule either.                                                                                                                                                                                                                                        |
| `bank.test.ts`           | 75      | Fetches from the fake bank among the op suite's steps, deletes of fetched lines and undo: rules 1 to 15, and an account's balance is its lines.                                                                                                                                                                                                                                                           |

:::

:::More{title="Where these statements stop"}

`allocate` promises its total only where every exact share fits a safe integer. Lines that nearly cancel, such as
-19,999,999.82 and 19,999,999.83, can make a share no number holds to the cent.

`apply_rules` twice is not once for every rule. `append-notes` and `prepend-notes` grow on every run, as in Actual's
`action.ts`. A rule that feeds another's condition takes a second run, because the rules run once each in rank order.
A rule reeve learned ("payee is X" sets a category) is such a rule: a drawn rule that sets the payee feeds it. The book
holds learned rules besides the drawn ones, so the property counts them. `apply-rules.test.ts` states all three cases
as ordinary tests.

What export then import keeps is stated narrowly, because a CSV is not a backup: the same money on the same days.

- A split parent comes back as a zero-amount row with its lines beside it.
- A transfer comes back uncategorized.
- The formula guard adds `'` to a payee that starts with `=`, `+`, `-` or `@`.
- The Category column is guessed to be the group's. `categoryField` picks another.

Only the backup, `export_book` then `restore_book`, keeps every row.

Not covered:

- A CSV export's splits and transfers coming back as they were, which they do not.
- A register edit of a transaction with two postings on one account, which stays refused from that account.
- Receipt photos, products and aliases.
- The web app's editor, beyond one end-to-end test of a starting balance.

:::

:::More{title="The breaks these properties caught"}

Each property was proven able to fail. A script applied one break at a time to the code of that day, ran the file, and
restored the code. Of the 41 breaks, these properties caught 38 at the default runs on the default seed.

| Property                  | Breaks caught                                                                                                                                                                                                                                                              |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Receipt arithmetic        | `allocate` keeps the leftover cents; gives them all to one share; `lineAmount` rounds down; multiplies floats; `receiptTotals` flips the difference; `planSplit` forgets the tip when spreading; `isPlanApplied` ignores the remainder; `isApplied` expects the tip spread |
| Register                  | a starting balance refused; memos lost on an amount edit; the own posting moved first; a restating edit rewrites postings; an entry loses split memos; a row's split lines take the wrong sign; a category allowed on a transfer outside the budget                        |
| Imports                   | every row added; a merge always reports a change; a match overwrites notes; matching in file order; alike rows swapped by notes                                                                                                                                            |
| Export and backup         | export writes tenths; a backup leaves rules out                                                                                                                                                                                                                            |
| `computeBudget`, envelope | an overspent balance carries; last month's overspending forgotten; a hold never returns; assigning raises To Budget; rolled income not held; rollover reads this month; a group sums the wrong column                                                                      |
| `computeBudget`, tracking | income balance adds activity; carries without rollover; saved subtracts spending; budgeted saved adds expenses; the view drops opening balances from income                                                                                                                |
| `apply_rules`             | a set action appends; every write reported as a change; what cannot be written is written; a side that is gone is run on; a rule replaces a split                                                                                                                          |

The ordinary tests in `found-by-properties/` caught the other three, as those runs do not reach them: a rule's
category on a transfer that cannot carry it, a category on a transfer that never touches the budget, and keeping a
transfer's category when an edit from its far side leaves the budget. The properties found them at 1,000 runs.

These files took 4.4 s on the clock at the default runs, side by side, and 12.8 s added up test by test (3 runs, 12.7 to
12.8 s, one machine). At 1,000 runs on a random seed they took about 7 minutes.

:::

## Known bugs caught

A test suite that passes says little until you know what it would catch. So the repository keeps the 22 bugs that the [ledger rules](../rules/ledger.md) guard against, as patches in `packages/engine/test/properties/known-bugs/`. The
benchmark puts each one back on the current code, one at a time, and runs the suite. `bugs.ts` there names the ordinary test
that must also fail with the patch applied.

The default 75 runs catch 21 of the 22 on the default seed. No sequence of operations can reach the other one, K7. A seed that catches a bug
at run 72 says little about the next seed. A bug that comes back can need more than 75 runs on a random seed, and
`pnpm test:properties` is for that.

:::More{title="Every bug, and how many runs it takes"}

The third column is the first six rules alone, at 300 runs on the default seed, before the rules and setup below the
table existed. The last two are the whole suite with a budget of 300 runs on seeds 20261102, 1, 2, 3 and 4. "-" means not caught.

| Bug | What it does                                                                 | Six rules (rule, runs) | Caught by rule   | Runs, default seed | Most runs, 5 seeds |
| --- | ---------------------------------------------------------------------------- | ---------------------- | ---------------- | ------------------ | ------------------ |
| K1  | Editing a transfer from the budget side wipes the other side's cleared mark  | missed                 | 7                | 7                  | 63                 |
| K2  | The same edit wipes the other side's reconciled mark and changes its amount  | 3, 67 runs             | 3                | 39                 | 39                 |
| K3  | Editing a transfer from the off-budget side drops the category               | missed                 | 8                | 55                 | 271                |
| K4  | `update_transaction` with empty postings leaves a transaction with none      | 1, 14                  | 1                | 10                 | 16                 |
| K5  | `update_transaction` with postings changes a reconciled posting              | 3, 34                  | 3                | 39                 | 39                 |
| K6  | Deleting a category leaves rules naming it                                   | 4, 7                   | 4                | 14                 | 14                 |
| K7  | A rule naming a missing category makes new transactions and imports fail     | missed                 | none             | -                  | -                  |
| K8  | A rule's category replaces the one picked on `create_transaction`            | missed                 | 9                | 3                  | 4                  |
| K9  | A transfer from an off-budget account is refused when a rule sets a category | missed                 | 10               | 14                 | 67                 |
| K10 | Rollover stops in a month past the rows `set_carryover` wrote                | missed                 | 11               | 4                  | 5                  |
| K11 | `merge_transactions` merges different amounts or accounts                    | 3, 15                  | 12               | 6                  | 19                 |
| K12 | A merge loses the dropped copy's category, split or transfer                 | missed                 | 12               | 6                  | 6                  |
| K13 | Learning rewrites a "payee is not X" rule                                    | missed                 | 13               | 7                  | 9                  |
| K14 | Deleting a reconciled transaction needs no confirmation                      | 3, 3                   | 3                | 7                  | 16                 |
| K15 | A rule can delete a reconciled transaction                                   | 3, 103                 | 3                | 14                 | 22                 |
| K16 | A rule can name what does not exist                                          | 4, 7                   | 4                | 72                 | 72                 |
| K17 | A transfer can count against Uncategorized                                   | 2, 284                 | 4                | 3                  | 20                 |
| K18 | A merge loses a reconciled posting                                           | 3, 7                   | 3                | 1                  | 4                  |
| K19 | Closing deletes an empty account and leaves its rules and note               | 4, 121                 | 4                | 10                 | 26                 |
| K20 | `set_note` writes a note on nothing                                          | missed                 | 4                | 6                  | 11                 |
| K21 | `delete_schedule` leaves its transactions linked to nothing                  | 4, 89                  | 4                | 6                  | 7                  |
| K22 | `move_budget` fails in storage for a missing category                        | failure, 133           | a `StorageError` | 14                 | 14                 |

K7 cannot be caught. K6 and K16 closed the way in, so no sequence of operations leaves a rule naming a missing
category, and [ledger rules](../rules/ledger.md) keeps steps from writing one behind the operations. Its ordinary test
in `ledger-integrity.test.ts` stays.

:::

:::More{title="The setup every run starts from"}

`SETUP` in `properties/steps.ts` puts what these bugs need in every book: transfers whose far side is marked, two copies
of a purchase, a habit with one payee, a rule for every other payee, and an empty account with a rule and a note.
Random steps then pick those on purpose part of the time. Without this, K3, K12, K13 and K17 took 70 to 260 runs on the
default seed.

The setup never changes, so `properties/run.ts` checks it once per test file, step by step in a book of its own. Every
run then writes it again unchecked, and stops when the book differs from the checked one. The states an undo can reach
inside the setup come from the checked one.

When every run checked the setup, the file took 15.2 s at the default of 75 runs (5 runs, 15.14 to 15.48 s, one machine),
and 137 s at 750, so time grows with the run count. Checking it once takes 16 to 19 s of processor time
against 29 to 34 s (two runs of each in turn, on a busy machine).

:::

:::More{title="The suite on the commit before the fixes"}

On commit `b6f6571`, the commit before the fixes in [ledger rules](../rules/ledger.md), the suite fails within four runs
on all of 30 seeds. The first failures on those seeds were rule 3 on 8, rule 9 on 5, rule 12 and rule 4 on 4 each, rule 13
and rule 7 on 3 each, and rules 1, 10 and 11 on 1 each. Rules 2, 5, 6 and 8 never fail first, and the stop at the first
failure hides any later ones.

`confirmReconciled` does not exist there, so the script removes it from inputs before they reach the operation.
Otherwise every confirmed delete would be refused and rule 3 would see fewer of them. The suite's own files are
otherwise unchanged. The script links `fast-check`, which came after that commit, into the temporary worktree.

:::

## Rerun the benchmark

Run `pnpm benchmark:properties` after you change a step's weight or add a step. It takes about 2.5 minutes at one seed and a
budget of 300 runs. Then set `DEFAULT_RUNS` in `properties/budget.ts` to the largest count on the default seed.

- For the numbers of the whole table, add `--seeds 20261102,1,2,3,4`. For some bugs, add `--only K3,K12`.
- To add a known bug, add a patch and an entry in `bugs.ts`.

The script works on temporary copies and a temporary worktree, never on the source tree. It exits 1 if a patch stops
applying, if a patch applies and its test still passes, if the suite fails with no bug put back, or if a reachable bug
is missed.

:::More{title="Run the suite on an old commit"}

`pnpm benchmark:properties --commit <commit> --seeds 30` runs the suite on an old commit. It cannot repeat the numbers
for `b6f6571`, which is not in this repository's history. Nor does it run on `9493803`, where today's suite does not
load for want of `@effect/vitest`.

:::

## Write operations

The generator covers 51 of the catalog's 132 write operations. The report of `pnpm test:properties` derives both lists
from the catalog and the keys of `STEP_KINDS`, with how often each operation ran and why it was refused. A run of 500 or
more fails if a covered operation never succeeds.

:::More{title="The 81 operations the generator does not cover"}

- `categorize_transactions`, which has a sequence of its own in `categorize.test.ts`. One more step in the generator
  changes what every seed draws, and K3 was then caught only after 135 runs.
- Bank setup, links, fetches, suggestions and dismissed lines (11). `bank.test.ts` draws `sync_bank_accounts` in a sequence of its own.
- Receipts, products, aliases and item categories (29).
- Templates and targets (6).
- Dashboards, widgets, custom reports and saved reports (22).
- Tags (4).
- Books: `create_book`, `update_book`, `set_default_book`, `delete_book`, `restore_book` (5).
- `make_transfer`, `apply_rule_categories` and `keep_payees_apart`.

:::

## Mutation testing

Mutation testing asks the opposite question: if one edit breaks the code, does any test notice? `pnpm test:mutation`
runs Stryker with the Vitest runner on `packages/engine/src/ledger`, and on `rules.ts` and `receipts.ts` in
`packages/contract/src`. Reports go to `reports/mutation/`, which git ignores.

It is an audit of the tests, run by hand. A full run takes more than 1.5 hours, so nothing runs it by itself: not
`pnpm check`, a git hook or CI. That is also why it has no score threshold. The timeout setting alone moved the score by
more than repeated runs differ. `REEVE_MUTATION_PROPERTIES=0` leaves the property suite out.

:::More{title="The score"}

Measured on 2026-12-31 on commit `356b688`, before the postings writes moved to `ledger/postings.ts` (REE-186), so
`accounts.ts` and `categories.ts` have changed since. A full run would have taken over an hour, so it covers only the
four files whose gaps REE-67 closed, with the property suite, concurrency 4:

| File                   | Mutants | Score  | Killed | Timeout | Survived | No coverage |
| ---------------------- | ------- | ------ | ------ | ------- | -------- | ----------- |
| All four               | 1,340   | 84.10% | 1,068  | 59      | 189      | 24          |
| `ledger/accounts.ts`   | 142     | 69.01% | 98     | 0       | 42       | 2           |
| `ledger/categories.ts` | 353     | 81.59% | 288    | 0       | 59       | 6           |
| `ledger/payees.ts`     | 128     | 81.25% | 104    | 0       | 21       | 3           |
| `rules.ts`             | 717     | 88.84% | 578    | 59      | 67       | 13          |

Score is (killed + timeout) / mutants.

The last full run was on 2026-11-03 on commit `6d9675b`: 3,280 mutants, 71.89%, of which `engine/ledger` 75.18%,
`rules.ts` 53.65% (507 mutants) and `receipts.ts` 75.44%. Only `rules.ts` compares with the table above, and its code
has grown since. That run kept no score per ledger file.

The survivors of the four files have not been read one by one. The gaps the run of 2026-11-03 found in them have tests
now. One known gap is left in typed amounts: no test divides, so `/` read as `*` passes. `receipts.ts` has not been
measured since 2026-11-03.

:::

:::More{title="How long a run takes, and how to split it"}

To run a file in parts, give line ranges: `pnpm test:mutation --mutate "packages/contract/src/rules.ts:1-271"`. Each
part overwrites the report.

| Part of the run of 2026-12-31 | Mutants | Wall time |
| ----------------------------- | ------- | --------- |
| The three ledger files        | 623     | 48 min    |
| `rules.ts`, lines 1 to 271    | 372     | 99 min    |
| `rules.ts`, lines 272 to 628  | 345     | 54 min    |

That was on an 8-core Mac shared with other agents, at load averages of 5 to 10. A run of all four files at once, at loads near
20, was stopped at 2 hours, and so was `rules.ts` whole at 87%.

The full run of 2026-11-03 took 92 minutes with the property suite and 57 without it, at concurrency 6.

The limiter is probably importing test files, which is inferred and not profiled. In that run a covered mutant had 9.3
test files covering it on average. One engine test file measured once took 1.29 s, 66% of it import. The Vitest pool
does not matter: on `payee-insights.ts`, three alternating runs each took 118 s with threads and 120 to 121 s with
forks, with the same score every time.

:::

:::More{title="What moves the number"}

- **Stryker's sandbox hides the contract.** It links each package's `node_modules` from the real tree, so
  `@reeve/contract` reaches unmutated source. Before the aliases in `vitest.mutation.config.ts`, 48 of 48 sampled
  `rules.ts` mutants showed no coverage. After them, the same 48 scored 74.47%.
- **Stryker's tsconfig step crashes on TypeScript 7** (`ts.parseConfigFileTextToJson is not a function`).
  `tsconfigFile` names a file that does not exist, which skips it.
- **A short timeout inflates the score.** An earlier full run scored 74.51% with Stryker's default `timeoutMS` of 5,000
  and a load average of up to 16. Of its 145 timeouts, 109 survived in the run of 2026-11-03, with `timeoutMS` at 60,000.
  `rule-references.ts` fell from 83.76% to 70.09%. That earlier run also left out the tests of `apps/web` and the other
  packages, so the two runs differ in more than the timeout.
- **What repeats.** `rules.ts` run alone detected 270 mutants against 272 in the full run, 53.25% against 53.65%, with
  12 timeouts against 23. Six runs of `payee-insights.ts` gave the same counts. No other target was repeated on this
  config.

:::

:::More{title="What the property suite adds"}

Measured on 2026-11-03. It detects 56 mutants nothing else detects, 1.71 points overall: 50 in `ledger` and 6 in
`rules.ts`, none in `receipts.ts`. The two runs agree otherwise, since no mutant was detected only without the suite. It
also reaches 83 `ledger` mutants that no other test covers (no coverage falls from 120 to 37), though 63 of those
survive it. The test credited with kills is the one random-operations test, with 54 of the 56. The other 2 are timeouts
that survive without the suite.

It earns its 15 s, modestly. It costs 39% of a mutation run's wall time here, and most of what it can detect one mutant
at a time the ordinary tests detect already.

:::

A mutant is a single edit at 75 runs, so this does not measure sequences of edits. For those, see [the known-bug table](#known-bugs-caught).

## Nightly

`.github/workflows/nightly.yml` runs four jobs every night on `master`:

| Job          | Runs                                                                | Proves                                             |
| ------------ | ------------------------------------------------------------------- | -------------------------------------------------- |
| `properties` | `pnpm test:properties` at a random seed, which it prints first      | The properties hold at 2,000 runs                  |
| `known-bugs` | `pnpm benchmark:properties`                                         | The suite still catches every known bug            |
| `browser`    | `pnpm test:e2e`                                                     | The browser tests pass on Linux                    |
| `desktop`    | `pnpm check:desktop`, on Linux: it needs neither Electron nor a Mac | The bundles are complete, and server and CLI start |

It does not run mutation, nor `pnpm package`, which needs a Mac.

A failure is reported in one GitHub issue, "The nightly run fails", assigned to the owner. Close it when the causes are
fixed. A green night does not close it, as another seed may pass by luck.

To replay a seed at full length without using this machine, run
`gh workflow run nightly.yml --ref <branch> -f seed=<seed>`. It runs only `properties`.

:::More{title="What the report holds, and who may write it"}

The `report` job opens the issue with each failed job's seed, rule and counterexample, or the end of its log. While the issue is open, the
next failure is a comment on it. Only that job may write, and only to issues.

A run started by hand is not reported unless asked: `gh workflow run nightly.yml -f report=true`.

:::

## Frozen purchases

Purchases is disabled in the normal product ([purchases rules](../rules/purchases.md)), but its tests still run. Every other
financial test uses the normal, disabled capability.

:::More{title="Which suites switch purchases on"}

The receipt suites of the engine, and the input and recategorization suites that use receipts, switch the capability on
(`test/purchases-on.ts`) to preserve historical behavior.

The receipt and product browser suites are conditional on the source capability. Before running those workflows, enable it in the source and
regenerate the catalog. While they are skipped, they are not evidence that an enabled browser build works.

`purchases-frozen.test.ts` in the engine and CLI test folders verifies disabled operations, public schemas, HTTP, MCP and
CLI discovery, old populated books, applied splits, reference maintenance, undo, and backup and restore with photos.
`apps/web/src/shell/shell.test.ts` and `packages/e2e/test/purchases-frozen.e2e.ts` verify hidden entry points and guarded
direct links, including no purchase queries from the register on desktop or phone.

:::

## How the suite came about

:::More{title="The five steps of the plan, all done"}

The epic is REE-55 on the board.

1. **The first six rules (REE-56).** The suite that draws random operations, and rules 1 to 6.
2. **Known-bug benchmark (REE-57).** The suite catches every known bug that operations can reach.
3. **Round trips and pure functions (REE-58).** They found eleven bugs, described in [ledger rules](../rules/ledger.md).
4. **Mutation score (REE-59).** Stryker on the ledger, `rules.ts` and `receipts.ts`, run by hand, and a nightly job for
   long property runs.
5. **Close the gaps the mutation run found (REE-67).** The score under [mutation testing](#mutation-testing) covers the
   files they were in.

:::
