# Budget

The monthly budget, envelope (Actual's default, zero-based) or tracking, and the targets that fill
it. The budget is computed from the ledger and never stored ([model.md](model.md)).

## `computeBudget` is Actual's arithmetic as a pure function

`computeBudget` in `packages/contract/src/rules.ts` computes every month from the one before, as
Actual's envelope and tracking spreadsheets do. Change the arithmetic there, never in the view or a client. It
runs in the browser too, so it reads only what it is given.

`packages/engine/src/budget/view.ts` feeds it from the ledger: each category's activity, the income that has no
category (`otherIncome`), what each month assigns, the `carryover` flags and the month's hold.

In an envelope budget:

- A category's balance is what it was given plus its activity plus last month's balance.
- A negative balance carries over only when the category rolls over. Otherwise it comes out of next month's To
  Budget.
- To Budget is income plus last month's To Budget and hold, minus what is assigned, last month's overspending
  and this month's hold.
- An income category's balance is its activity. Its `carryover` mark holds its income for next month, unless the
  month has a hold of its own (`hold_for_next_month`).

In a tracking budget:

- A category's balance is budgeted plus activity, plus last month's balance only when it rolls over.
- Nothing else carries between months, and a hold means nothing.
- Saved is income plus spending.

In both, a group's figures are the sums of its categories' own figures. Nested totals never enter them.

Enforced by: `packages/engine/test/properties/compute-budget.test.ts`,
`packages/engine/test/properties/tracking.test.ts`,
`packages/engine/test/properties/properties.test.ts` (rule 2 `everyCentHasAPlace`, envelope only)

## Rollover goes on until turned off

A month with no budget row takes the latest row before it, in every month, also past the months
`set_carryover` wrote.

Deleting a category into another adds up their amounts month by month and keeps the other's
rollover. What `set_carryover` said about the deleted category goes with it, as in Actual.

Departure from Actual: its rollover flag stops at the last created month.

Enforced by: `packages/engine/test/properties/properties.test.ts` (rule 11 `rolloverAsSaid`),
`packages/engine/test/found-by-properties/moving-a-category-keeps-rollover.test.ts`

## An envelope budget refuses an amount on an income category

In an envelope budget, `set_budget`, `move_budget`, `cover_overspending`, `cover_overbudgeted` and
`apply_budget_action` with a category refuse an income category, with an error that names tracking budgets. An
envelope budget counts income as it arrives, and neither Actual's arithmetic nor reeve's reads a budgeted amount
on an income category.

- `set_carryover` still takes an income category, since that mark holds income for next month.
- A tracking budget takes an amount on income, as Actual's does.
- Applying one income category's targets in an envelope budget fails with the same error. Applying
  a whole month leaves income out.
- Month-end cleanup skips an income category's leftover rules with a warning, so one cannot stop the
  rest.
- Rows a book already holds stay. The envelope arithmetic ignores them.

An envelope budget has no "Expected" income amount: a person who plans income uses a tracking budget.

Departure from Actual only where its interface cannot go: its `setBudget` accepts the write and the
budget stays the same.

Enforced by: `assignableCategory` in `packages/engine/src/budget/actions.ts`,
`packages/engine/test/budget-actions.test.ts`

## Targets are note lines, edited as structured data

A category's targets are its `#template`, `#goal` and `#cleanup` note lines, and nothing else
stores them. Every note line that parses opens in the editor, and a person can still read the note.

Never write those lines yourself, from an agent or in code outside the templates module: use
`set_category_targets`. In the UI, never ask a person for syntax. Say "targets", and show the note lines only in
the editor's read-only "Advanced: how this is stored". Operation names (`apply_templates`,
`apply_category_templates`) keep Actual's word.

- `packages/contract/src/targets.ts` (browser-safe) defines:
  - a `Target` per kind the grammar has (`simple`, `periodic`, `by`, `percentage`, `schedule`, `average`,
    `copy`, `remainder`, `goal`)
  - leftover rules (`give-back`, `send`, `receive`, `pool-give`, `pool-receive`, `pool-cover`)
  - the editor's kinds and wording, and a sentence per target
  - Actual's validation with its tests
- Money is in cents. A percentage names its income category by id.
- `get_category_targets`, `list_targets`, `set_category_targets` and `preview_category_targets`
  (`packages/engine/src/templates/targets.ts`) read and write them. The note parser and `unparse`
  are in `packages/engine/src/templates/notes.ts`.
- `set_category_targets` validates as the editor does, then rewrites template lines in place.
  - The first old line takes the first new one, extra old lines go, and extra new lines follow the last.
  - Text before a line's `#` is kept, and a prose line right above a template stays its description.
  - Without any template line, new lines follow the note after a blank line.
  - Every other line stays, including ones that do not parse, which come back as `unreadable`.
  - `#cleanup` lines change only when `leftovers` is given.
- `preview_category_targets` runs `computeTemplates` on unsaved targets without writing.
- "Send leftovers to a category" is a pool named after it.
  - The giver gets `#cleanup <Name> source` and the receiver `#cleanup <Name> sink`. The sink line goes when no
    one gives to it.
  - A pool whose only taker is its namesake reads back as `send`.
  - Renaming the receiver orphans the pool until the givers are saved again.
- What the form can express is what the grammar can express. A target refers to a schedule by its name, so
  renaming a schedule breaks its target, as in Actual's notes mode.

reeve does not use Actual's UI store (`goal_def` JSON plus a `source = 'ui'` flag). That store gives a category
two places its targets may live, and a note that can disagree with what the budget does.

Enforced by: `packages/engine/test/templates-targets.test.ts`,
`packages/contract/test/targets.test.ts`, `apps/web/src/budget/budget-page.served.test.ts`,
`packages/e2e/test/targets.e2e.ts`
