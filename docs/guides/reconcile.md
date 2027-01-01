# Reconcile an account

Reconciling checks an account against your bank statement and locks what you checked. Do it when a statement arrives, so that you look for a mistake in one month of transactions and not in a whole year.

## What the marks mean

Each row on the :Go[Transactions]{page="transactions"} page ends with a mark.

- **A ring** means not cleared. The bank does not show the transaction yet.
- **A tick** means cleared. The bank shows it.
- **A lock** means reconciled. You checked it against a statement.

Click a ring or a tick to switch between the two. Transactions from a connected bank arrive cleared, and so do most from a file. The ones you type in start with a ring unless you tick **Cleared**.

## Check against a statement

::::Steps

:::Step{title="Clear what the statement shows"}

Pick the account in the dropdown. Go through the statement and click the ring of each transaction you find on it.

Watch **Cleared** above the list. It is the total of the cleared transactions, and it should reach the statement's balance.

:::

:::Step{title="Enter the statement's balance"}

Open **Account actions**, the button with three dots, and choose **Reconcile…**. Type the closing balance into **Statement balance**. If you owe the amount, as on a credit card, enter it with a minus sign.

:::

:::Step{title="Reconcile"}

When the two balances agree, press **Reconcile**. Every cleared transaction in the account gets a lock.

:::

::::

## If there is a difference

The dialog shows a **Difference**, and **Reconcile** stays off. Close the dialog and look for the cause first. It is usually one of these.

- A transaction on the statement is not cleared, or not in reeve.
- A transaction is cleared but not on the statement.
- A transaction is in the list twice, or has the wrong amount.

If you cannot find the cause, tick **Add an adjustment transaction for the difference** and reconcile. reeve adds one transaction dated today that makes up the gap. On a budget account it still needs a category, so give it one.

## After you reconcile

The amount and the account of a locked transaction can no longer change. You can still change its date, payee, category and notes. Leave **Cleared** ticked when you do, because the cleared balance counts it.

reeve shows the date you have reconciled through above the list. If you have cleared transactions waiting and the last reconciled one is 45 days old or more, a message reminds you.

:::More{title="I locked something that is wrong"}

If you reconciled a moment ago, press :Key{name="undo"}. The locks come off.

Later on, there is no button that unlocks one transaction. Delete it and add it again with the right amount. reeve asks before it deletes a reconciled transaction, because the balance you agreed on changes with it.

:::

:::More{title="Do I need this with a connected bank?"}

Not as often. reeve compares your cleared balance with the bank's after each fetch and says so when they differ. Reconciling still protects older transactions from a change you did not mean to make.

:::

## Next

:::Links

- [Work with transactions](transactions.md) Find, correct and merge.
- [Undo and back up](undo-and-backups.md) Take back a change.

:::
