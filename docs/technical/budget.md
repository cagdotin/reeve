# The budget is computed

reeve stores the decisions you make about a month and works out every other number in the budget from the ledger. No balance is saved, so no balance can be out of date.

## What is stored and what is worked out

| reeve stores                                 | reeve works out                          |
| -------------------------------------------- | ---------------------------------------- |
| The amount you assign to a category          | What you spent in the category           |
| Whether the category rolls over overspending | What is left in the category             |
| The money you hold for next month            | What is left to assign, called To Budget |

Saved totals would be quicker to read. They would also need an update after every edit, import, and undo. One missed update gives you a wrong number that looks right.

Suppose you move a purchase from March to February. reeve changes one date. When you next open the budget, February and every month after it already agree with the ledger.

The cost is work on each read, because a month depends on the month before it. Every budget reeve shows starts from the first month of the book and goes forward.

## How money moves between months

Say you give Groceries 300.00 in January.

- **You spend 280.00.** The 20.00 that is left moves to February, on top of what you assign then.
- **You spend 320.00.** Groceries ends at -20.00. In February the category starts again from zero, and the 20.00 comes out of To Budget.
- **You spend 320.00 and the category rolls over overspending.** The -20.00 stays with Groceries in February, and To Budget is not touched.

Rollover stays on until you turn it off. In Actual Budget it stops at the last month that was created.

## Two ways to budget

Those examples describe an **envelope** budget, the default. You assign money you already have, and To Budget shows what has no job yet. This suits people who want every cent planned.

A **tracking** budget compares a plan with what happened. You can plan income as well as spending, and the result is what you saved. A category's balance moves to the next month only when it rolls over.

reeve keeps the assigned amounts for each way separately. If you switch a book from one to the other and back, your numbers are still there.

## Targets fill in the amounts

A target says what a category needs, such as 100.00 every month or 600.00 by June. When you apply targets, reeve turns them into assigned amounts. From then on those are ordinary amounts that you can change.

reeve keeps a target as a line of text in the category's note, in the format Actual Budget uses. You edit it in a form and never have to write that text. The advantage is that there is one place where a target can be. The drawback is that a target names a schedule by its name, so the target breaks when you rename the schedule.

:::More{title="How do nested categories add up?"}

A category can sit under another one. Each has money of its own, and each can be assigned, spent from, and rolled over.

The app also shows a parent with everything below it added in. That total is for reading only. To Budget and the group totals add up each category's own figures, so nothing counts twice.

:::

:::More{title="Which money counts as income?"}

In an envelope budget, money on an income category counts when it arrives. So does money that enters a budget account without an income category, such as an opening balance or a transfer from an account outside the budget.

An envelope budget refuses an assigned amount on an income category, because nothing would read it. To plan income, use a tracking budget.

:::

## Next

:::Links

- [Every cent has two sides](ledger.md) Where the spending figures come from.
- [One list of operations](operations.md) How a change to the budget reaches the book.
- [Budget rules](../rules/budget.md) The full arithmetic, for people who change the code.

:::
