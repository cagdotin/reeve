# Add a receipt and see what things cost

A receipt lists what one payment bought. Add receipts to split a payment by category and to follow the price of the things you buy. This guide takes one receipt from its photo to its prices.

reeve does not read photos. You type the lines, or [an agent](agents.md) of yours adds the receipt for you. The photo stays beside the lines so that you can check them.

## What reeve does by itself

- It links a receipt to a transaction when the match is sure.
- It does not change a transaction until you apply the receipt, or you turn on **Apply receipts automatically**.
- It fills in the product of a line you have taught it before.

You can [undo](#take-back-a-step) all of it.

## Add the receipt and match it

::::Steps

:::Step{title="Create the receipt with its photo"}

Open **Purchases**. On the **Receipts** tab, press **New receipt**. Enter the **Store**, the **Date** and the **Total paid**. Press **Choose photos**, or drop the files on the box under **Photos**. Then press **Create receipt**. The receipt opens.

To start from the payment instead, open the menu on its row in :Go[Transactions]{page="transactions"}, choose **Attach receipt…** and press **New receipt from this transaction**. The store, date and total are filled in, and the receipt is linked to that transaction.

:::

:::Step{title="Enter the lines"}

Type each line as the receipt prints it under **Add a line…**, with its quantity, price and total, and press **Add**. A new receipt shows this row already. Later, press **Add line** to show it.

For tax, a discount, a tip or a fee, press **Add** beside **Adjustments**, then choose the kind and enter the amount. A discount is negative.

The lines and adjustments must add up to the total. If they do not, a message at the top says how far off they are. Check for a missing or mistyped line before you press **Balance with an adjustment**, which books the difference as **Rounding**.

:::

:::Step{title="Give every line a category"}

Choose one under **Category** on each line. When more than one line has none, **Categorize all as…** at the top gives the rest the same one.

:::

:::Step{title="Check the payment"}

The part above the lines shows what paid the receipt. When a transaction is linked, it says **Paid by** and the payee. **Linked by itself** means that reeve made the link. If it is right, you can leave it, or open **Payment actions** and choose **Confirm link** to take the words away. If it is wrong, choose **Unlink** there.

If it asks **Paid by … ?** with a question mark, it found a likely transaction but is not sure. Press **Link** if it is right, or **Not this one**. The list of receipts shows **Confirm payment** for such a receipt. More choices are below it, under **1 other** or **2 others**, for example.

If it says **No payment found**, wait for the transaction to arrive. reeve looks again after every import and bank sync, and **Find payments** on the Receipts tab looks now. If no transaction in this book will ever pay the receipt, press **Paid in cash** or **Paid elsewhere**.

You can also link from the payment's side: choose **Attach receipt…** on its row, and press **Link** beside the receipt.

:::

:::Step{title="Apply it to the transaction"}

Under the payment, reeve shows what each category gets. Press **Apply to transaction**. The transaction is now split by category, and the receipt says **Applied to the transaction**. The button waits until the receipt has lines and every line has a category.

:::

::::

:::Careful

Applying by hand replaces a split that the transaction already has, including one you made yourself.

:::

:::More{title="When does reeve link a payment without asking?"}

All of these must hold:

- The amount is exactly the same.
- The bank booked it from 1 day before to 3 days after the receipt's date. It can be 5 days after when the bank's text gives the day of the purchase, and that day must be the receipt's.
- reeve recognizes the store: the payee's name is similar, the payee has paid this store before, or the bank's text gives a time within 15 minutes of the receipt's.
- No other transaction and no other receipt fits as well.
- The receipt is not a possible duplicate.

Anything less is only suggested. A pair that you unlink, or answer with **Not this one**, is never linked by itself again.

:::

:::More{title="The amounts differ"}

A bank amount up to 30% above the receipt may be a tip, and reeve suggests it without linking it. When you apply, what the receipt does not cover is spread over its categories, or stays in the transaction's old category. Point at the split before you apply to read which. If the transaction is already split and reeve shows an error instead of **Apply to transaction**, give the transaction one category in :Go[Transactions]{page="transactions"} first.

:::

:::More{title="Apply receipts automatically"}

This is off. Turn it on under **Receipts** in :Go[General settings]{page="general"}. A receipt then splits its transaction as soon as it adds up, every line has a category and one transaction pays only it.

reeve still leaves two kinds for you to apply: a receipt whose transaction is already split by you, by a rule or by **Apply to transaction**, and a receipt that was ready before you turned this on.

:::

## When a receipt may be added twice

The Receipts tab can say that receipts **may be the same one added twice**, and mark a row **Duplicate?**. Two receipts have the same day, the same total and the same or a similar store, or one has no store.

It is a warning. reeve hides and deletes nothing, and both count in **Item spending**. It links neither one by itself until you settle it.

- If it is one purchase, delete the copy: open it, then choose **Delete receipt…** under **Receipt actions**.
- If you bought the same thing twice, link each receipt to its own transaction. If reeve already linked both, choose **Confirm link** under **Payment actions** on one of them. The warning then goes away. A receipt marked **Paid in cash** or **Paid elsewhere** has no transaction to link, so its warning stays. You can ignore it.

## See what things cost

A product is one thing you buy, whatever a receipt prints for it. Prices build up when lines have products.

### Give a line its product

Click a line, and under **Product** pick a suggestion or choose **Create** with the name. With **Remember for this store** ticked, reeve fills in the product the next time that store prints the same line.

To do many at once, open **Purchases**, then the **Products** tab. A message there counts the lines without a product. Press **Show** and assign them in the list.

### Read the prices

The **Products** tab lists each product with when you last bought it and its latest price. Click one to see:

- the latest price per unit, and how it changed at the same store
- the price over time, once you have bought it on two days
- each purchase, and the stores side by side when there are two or more

If reeve cannot work out a price per unit, press **Edit** on the product. Choose **Compare prices per**, and enter what **One piece holds**.

### See where the money went

On the Products tab, open **More for products** and choose **Item spending**. It is also in :Go[Reports]{page="reports"}. Group by **Item category**, **Product** or **Store**, and choose the time frame.

:::More{title="Item categories"}

An item category says what a thing is, such as dairy or cleaning. It is separate from your budget categories. Open **More for products** and choose **Item categories…** to add them. Give one a budget category, then give products the item category under **Edit**. Their lines take that budget category unless a line has its own. A receipt that you already applied keeps its categories.

:::

## Take back a step

Press :Key{name="undo"}. It takes back the latest change, and you can press it again to go further back. [Undo, back up and restore](undo-and-backups.md) has the details.

- When reeve links or applies a receipt because of something you did, that is part of the same step. One undo takes back both.
- A link or a split that you made with a button is a step of its own. So is each photo.
- A link made during an import or a bank sync is part of that step, so undo also takes back what it brought in, and later syncs leave those lines out. To remove only the link, open **Payment actions** on the receipt and choose **Unlink**.

Unlinking or deleting a receipt does not put back the category a split replaced. Undo the apply while it is the latest change, or change the transaction in :Go[Transactions]{page="transactions"}.

## Next

:::Links

- [Work with transactions](transactions.md) Edit a split yourself.
- [Let an agent or the terminal help](agents.md) Have an agent enter receipts for you.
- [Read a report](reports.md) See the rest of your spending.

:::
