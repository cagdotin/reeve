# Every cent has two sides

reeve records every transaction as money that leaves one place and arrives in another. Because the two sides must cancel out, money cannot appear or vanish without a trace.

Accountants call this double entry. You never have to think about it while you use the app, where a transaction is an amount, a payee, and a category. Underneath, reeve writes it as two or more **postings**. A posting is one amount on one account, and the postings of a transaction add up to zero.

## A week of money

Say your salary arrives, you buy groceries, and you put some money aside.

| What happened  | Posting            | Posting          | Sum  |
| -------------- | ------------------ | ---------------- | ---- |
| Salary arrives | Checking +2,400.00 | Salary -2,400.00 | 0.00 |
| You buy food   | Checking -45.20    | Groceries +45.20 | 0.00 |
| You save       | Checking -300.00   | Savings +300.00  | 0.00 |

Checking now holds 2,054.80, if it started empty. Nobody stored that figure. It is the sum of the postings on Checking, and the 45.20 you spent on food is the sum of the postings on Groceries.

The minus on Salary looks odd at first. It marks the place the money came from. The app turns signs around where a person expects it, so income shows as a positive number.

## Categories are accounts too

In reeve's ledger, Groceries is an account like Checking. What differs is the type:

- **Assets and liabilities** are what you call accounts: checking, savings, a credit card, a loan.
- **Income and expenses** are your categories.
- **Equity** holds one system account, Opening Balances. It is the other side of the balance an account starts with.

A purchase without a category still needs a second side, so reeve puts it on a system account called Uncategorized. The budget shows how much is waiting there.

A split fits the same shape. One payment of 60.00 can have 45.00 on Groceries and 15.00 on Household. That is three postings, and they still add up to zero.

## Amounts are whole cents

reeve stores 45.20 as the integer 4520. Computers store most decimal fractions inexactly, and small errors add up over thousands of rows. Whole cents add exactly, so the test "does this sum to zero" has a yes or no answer.

## Why not one row per transaction

[Actual Budget](https://github.com/actualbudget/actual), which reeve takes as its reference, stores single entries: one row with an amount and an optional category. That is less to write and it works well for budgeting.

Its weak spot is a transfer. Two rows describe one movement, and code has to keep them in step. reeve has one transaction with a posting on each account, so there is no second copy that can drift.

Double entry costs more in other places. Every edit from the app has to become balanced postings, and every list has to turn postings back into the line a person expects. We think that is a good trade. That translation is written once, and the balance check then guards every change to a transaction's amounts.

:::More{title="What about a category on a transfer?"}

Money that moves from a budget account to an account outside the budget, such as a loan, can count as spending. Both sides of that transaction are already real accounts, so neither side is a category.

reeve notes the category on the posting outside the budget. The postings stay as they are, and the budget counts the payment against the category.

:::

:::More{title="What happens to the ledger when I edit or undo?"}

An edit replaces the transaction's postings and checks the sum again. A reconciled posting keeps its account and its amount, or reeve refuses the edit.

Undo puts back rows that passed the check when they were first written. A restored backup is copied as it is, even if something in it does not balance. Refusing it could leave you without a book, so reeve's book check names the transactions that do not add up.

:::

## Next

:::Links

- [The budget is computed](budget.md) How the month's budget comes out of these postings.
- [From a bank line to a transaction](bank-data.md) How a line from your bank becomes balanced postings.
- [Model](../rules/model.md) The exact rules, for people who change the code.

:::
