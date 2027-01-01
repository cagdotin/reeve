# Import a bank file

Import a file when your bank is not connected, or when you need older transactions than the connection gives. You download a statement from your bank, and reeve shows you every row before it adds anything.

reeve reads CSV, OFX, QFX, QIF and CAMT.053 files. If your bank offers a choice, take OFX, QFX or CAMT.053. In those files the bank has already said which value is the date and which is the amount, so there is less to check.

## Import the file

::::Steps

:::Step{title="Open the account"}

On the :Go[Transactions]{page="transactions"} page, pick one account in the account dropdown. A file always goes into one account, so the import is not there while you look at **All accounts**.

Open **Account actions**, the button with three dots, and choose **Import transactions…**.

:::

:::Step{title="Choose the file"}

Press **Choose a bank file…** and pick the file you downloaded. reeve reads it and lists the rows. Nothing is in your account yet.

:::

:::Step{title="Check the preview"}

Look at a few dates and amounts. Money that left the account is negative.

**Status** says what happens to each row. Untick a row to leave it out.

:::

:::Step{title="Import"}

Press the **Import** button, which counts the rows you ticked. To take the whole import back, press :Key{name="undo"}.

:::

::::

## What the status means

- **New.** reeve adds the row as a transaction.
- **Matches.** The transaction is already there, for example because you entered it by hand. reeve fills in what is missing and does not add a second one.
- **Already there.** Nothing to do. These rows start unticked.
- **May already be here.** A new row that looks like one the bank connection brought in. Compare the two before you import it.

Statements that overlap are fine, and so is the same file twice. reeve recognizes the rows it has seen.

## When the preview looks wrong

:::More{title="The columns of a CSV are mixed up"}

Every bank writes CSV in its own way, so reeve guesses the columns. Above the rows, choose the right column for **Date**, **Payee**, **Amount** and the others. Use **Inflow** and **Outflow** if your bank keeps money in and money out in separate columns.

If the first row holds a transaction instead of column names, untick **Header row**. If payments show as positive, tick **Flip amounts**.

:::

:::More{title="Day and month are swapped"}

A date such as 03/04/2026 can be read two ways. When the whole file fits more than one order, reeve asks you to choose under **Date order**. You can change that choice yourself too.

:::

:::More{title="Some rows could not be read"}

reeve does not guess at an amount or a date it cannot read. It says above the list how many there are, names the first few, and imports the rest. Add the missing ones by hand.

:::

:::More{title="A purchase came in twice"}

Two files without the bank's own numbering can give one purchase different dates. After the import, [merge the two copies](transactions.md) on the Transactions page.

:::

## Next

:::Links

- [Work with transactions](transactions.md) Sort what you brought in.
- [Reconcile an account](reconcile.md) Check the account against your statement.
- [Connect a bank](connect-a-bank.md) Fetch instead of downloading files.

:::
