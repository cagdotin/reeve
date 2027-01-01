# Write a rule

A rule changes transactions as they arrive, for example by giving every purchase at one shop the same category. Write one when you keep making the same correction.

You may not need to. reeve [learns a payee's category](payees.md) as you categorize. Your own rule helps when the category depends on more than the payee, or when you want to change something else, such as the notes.

## Write one

::::Steps

:::Step{title="Start a rule"}

Open :Go[Rules]{page="rules"} and click **New rule**. To start from a transaction, open it and click **Add a rule**. Its payee and category are then filled in.

:::

:::Step{title="Say when it applies"}

Under **When**, pick a field, a comparison, and a value. For example: **Payee** **is** Spotify.

Click **Add condition** to narrow it. With more than one condition, choose whether a transaction must match **all** or **any** of them.

:::

:::Step{title="Say what it does"}

Under **Then**, choose what to set. For example: **Set** **Category** to Subscriptions. Click **Add action** to do more than one thing.

:::

:::Step{title="Check what it matches"}

**Matches** counts the existing transactions that fit and shows a few of them. If you see one that does not belong, narrow the conditions.

:::

:::Step{title="Save it"}

Click **Save rule**.

:::

::::

## What changes in your existing transactions

When you give a rule a category, or change its category, **Save rule** also puts that category on the transactions it already matches. This includes ones you categorized by hand. Splits and transfers stay as they are. The editor tells you the number before you save.

The rule's other actions do not run on them. To run every action on the transactions it matches, click **Save and apply**.

:::Careful

A rule can delete transactions. **Save and apply** then deletes every transaction the rule matches. reeve shows the number and asks you to click again.

:::

If the result is wrong, undo it with :Key{name="undo"}.

:::More{title="Which rule wins when two match?"}

Every rule that matches runs, and a later one can replace what an earlier one set. The list shows the order.

Each rule has a **Stage**. **Pre** rules run first and clean up payees. **Default** rules run next, and most rules belong there. **Post** rules run last.

Within a stage, rules with exact conditions run after broad ones, so the more exact rule usually wins. If you need a rule to win over others, set its stage to **Post**.

:::

:::More{title="What is an account number worth a rule?"}

Some banks send the account number of the other party. When a number always belongs to one payee, or to another account of yours, a notice on the Rules page offers a rule for it. Click **Review** to see each one.

- **Rule: always** and the payee's name gives its transactions that payee.
- **Make transfers to** and the account's name turns them into transfers, also the ones you have already.
- **Dismiss** removes the suggestion.

Such a rule still works when the bank changes the text it sends.

:::

:::More{title="What about transactions that still have no category?"}

Sometimes a rule starts to match older transactions later, for example after you rename a payee. :Go[Transactions]{page="transactions"} then shows a notice with the button **Apply rules**. It gives a category to the transactions that have none. The categories you picked stay.

:::

:::More{title="Why did a transaction get this category?"}

Open the transaction. **How it got here** lists the rules that explain it and what each one changed. reeve works this out with the rules you have today.

:::

:::More{title="What do the warnings at the top mean?"}

reeve warns about rules that conflict, repeat another rule, name something you hid or deleted, or matched nothing in 12 months. Click **Show** to list them.

Deleting a rule does not change transactions. The ones it already changed stay as they are.

:::

## Next

:::Links

- [Keep payees tidy](payees.md) Give your rules one name for each shop.
- [Plan bills and income](schedules.md) Track payments that repeat.

:::
