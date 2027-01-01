# Connect a bank

Connect a bank when you want reeve to fetch your transactions instead of typing them in. The connection is free and read only, so no money can move, and no server of reeve's is involved.

reeve talks to your bank through Enable Banking, a service that connects to banks. You register there yourself, and your computer fetches from it directly. You register once, and it serves every bank you add.

## Set up the connection

::::Steps

:::Step{title="Register at Enable Banking"}

Open the [Enable Banking control panel](https://enablebanking.com/cp/applications) and sign in. Register an application, and choose **production**.

Enter `https://localhost/reeve` as the redirect address. This is where the bank sends you after you approve. Nothing needs to answer there. If the form refuses it, use any address you control that starts with `https:`.

The panel downloads a private key, a file that ends in `.pem`. Keep it, because the next step needs it.

Before you leave the panel, link your own bank accounts to the application. reeve can only reach the accounts you link there.

:::

:::Step{title="Give reeve the key"}

Enter the application ID, choose the `.pem` file, and enter the same redirect address you registered. Then press **Save**. reeve checks the key with Enable Banking before it keeps it.

::BankKey

The key stays in reeve's folder on this computer. You find the same form in :Go[Settings → Banks]{page="banks"}.

:::

:::Step{title="Link a bank"}

::BankLinks

1. Press **Add a bank…** and choose the country, then the bank.
2. Press the button that opens your bank. Sign in there and approve.
3. The bank sends you to the redirect address. The page may show an error, and that is fine. Copy the whole address from the address bar.
4. Paste it into **Address you landed on** and press **Continue**.

:::

:::Step{title="Choose where each account goes"}

reeve lists the accounts the bank shared. For each one, choose **A new account**, an account you already have, or **Leave out**.

You can leave **First day to take** empty. A new account then starts 89 days back. An account that already has transactions starts the day after its latest one, so that the same days do not come in again.

For more history, enter an earlier day now. Many banks give their longest history only in the first hour after you approve.

:::

:::Step{title="Fetch for the first time"}

Press **Link and fetch**. The transactions appear on the :Go[Transactions]{page="transactions"} page, already marked as cleared. In an empty account, reeve also adds a starting balance so that the total agrees with the bank.

:::

::::

## Fetch again

Press **Sync** on the Transactions page. It fetches every linked account you are looking at.

To fetch without pressing anything, turn on **Fetch by itself** in Settings → Banks. While reeve runs, it then fetches each account about every 6 hours.

Your rules run on what arrives. If you already entered a purchase by hand, reeve matches the bank's line to it instead of adding a second one.

reeve fetches only transactions the bank has booked. A card payment that is still pending arrives later.

## When something needs attention

:::More{title="The consent has ended, or ends soon"}

Your approval lasts as long as the bank allows, often about 180 days. Two weeks before the end, **Renew…** appears beside the bank in Settings → Banks. Press it and approve at the bank again. Your accounts stay linked.

:::

:::More{title="The bank allows no more fetches today"}

Banks allow about four fetches a day for each account, and reeve stops there. Wait until tomorrow, or press **Sync anyway** in the message. The bank may still refuse.

:::

:::More{title="A transaction I deleted does not come back"}

reeve remembers each line it took. If you delete one or undo a fetch, later fetches leave it out. To bring it back, open Settings → Banks, press **Left out…** beside the account, and press **Let back**.

:::

:::More{title="Some days are missing"}

Many banks give only about 90 days of history. If you have not fetched for longer than that, reeve names the days it got nothing for. Download a file for those days from your bank and [import it](import-a-file.md).

:::

:::More{title="The balance is off the bank"}

A message such as "12.00 off the bank" compares your cleared balance with the balance the bank reports. Look for a transaction that is deleted, doubled, or cleared too early.

If the message says the account has no starting balance, the bank did not report a balance reeve could use. A later fetch can add it, as long as the account holds only the bank's own transactions. Otherwise, add the difference by hand, dated before the first transaction.

:::

:::More{title="I want to disconnect"}

In Settings → Banks, **Unlink** stops fetching into one account. **Remove** beside a bank ends its consent and unlinks all its accounts. The transactions you already have stay in both cases.

:::

## Next

:::Links

- [Work with transactions](transactions.md) Sort what the bank sent.
- [Keep payees tidy](payees.md) Give shops the names you use.
- [Write a rule](rules.md) Categorize what arrives.

:::
