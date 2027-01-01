# Bank sync in depth

reeve fetches booked transactions from a person's banks, read only, and puts them through the same import as a
bank file. This page shows which module does what, how to try a change without touching a real budget, and what only
a real account can settle.

The provider is [Enable Banking](https://enablebanking.com). Each person registers their own free application there
and links their own accounts to it, so nothing passes through a server of reeve's. No money can move.

- For the steps a person takes, see [Connect a bank](../guides/connect-a-bank.md).
- For the idea, see [From a bank line to a transaction](bank-data.md).
- For every decision and the test that guards it, see [bank rules](../rules/bank.md).

## How a fetch runs

```mermaid
flowchart TD
  ask[sync_bank_accounts] --> claim[Claim the link,<br/>count the fetch]
  claim --> http[Ask the provider for<br/>booked lines and balances]
  http --> map[Read each line into a row,<br/>give it an id]
  map --> preview[Preview the import]
  preview -->|something changes| write[Write as one undo step]
  preview -->|nothing new| keep[Keep the lines and the result]
  write --> keep
```

The HTTP calls run outside any database transaction. The preview and the write share one, so they agree and no other write
comes between them. If one account fails, the failure lands on its own link and result, and the other accounts go on.

A link counts four fetches a day, and a fifth needs `force`. The count lives on the link, so neither a restart nor an agent gets past it.
The same holds for a fetch by the scheduler, which is off until a person turns on **Fetch by itself**. It then fetches each
account 6 hours after its last fetch, while reeve runs.

Rules, matching and undo are the import's, in `packages/engine/src/imports/reconcile.ts`. Bank sync adds no second path for
them.

## Where the code is

All of it is in `packages/engine/src/bank/`.

| Module           | What it does                                                                           |
| ---------------- | -------------------------------------------------------------------------------------- |
| `client.ts`      | Talks to the provider, and decodes what it answers                                     |
| `credentials.ts` | Reads and writes the application's key in `<home>/bank/`, readable only by its owner   |
| `links.ts`       | Consents, and which bank account feeds which account                                   |
| `rows.ts`        | Turns a line into an import row: day, amount, payee, notes and id. Touches no database |
| `sync.ts`        | One fetch, from the claim to the result                                                |
| `gaps.ts`        | How far back to ask, and the days the bank gave nothing for                            |
| `doubts.ts`      | Warnings about a match that may be wrong, worked out again on every fetch              |
| `auto-sync.ts`   | The scheduler                                                                          |
| `suggestions.ts` | Rules worth making on a counterparty's account number                                  |
| `schema.ts`      | The tables that hold consents and links. They stay outside undo                        |

How a payee comes out of a line's text has a page of its own, [Bank payees](bank-payees.md).

:::More{title="What a person sees, and where it comes from"}

- **A deleted line stays out.** `seen_imports` remembers every line an account took. **Left out…** in Settings → Banks
  brings a line back from the copy reeve kept. A line fetched before reeve kept lines comes back with the next fetch
  that covers it.
- **Deleting a bank transaction asks first** and says how far the account will be off the bank. When it looks like one
  entered by hand (same account and amount, within 7 days), **Merge** keeps the person's own with the bank's line.
  A line in the wrong place wants another category or a transfer instead. **Delete anyway** is for a bank's own mistake.
- **Two sides of one movement that arrived apart** become one with **Make transfer**, with both selected under
  **All accounts**, or with a rule that sets **Transfer to**.
- **The starting balance** comes with the first fetch. When the bank gives no balance of booked money then, the sync says so.
  A later fetch sets it, unless transactions of the person's own came into the account first.
- **After more than 89 days without a fetch**, reeve asks for all the days since. Many banks give only about 90 days, so the sync
  names the days it got nothing for.
- **Renewing a consent** keeps the accounts linked. A consent lasts as long as the bank allows, about 180 days, and **Renew…** appears two weeks before its end.

:::

## Try it on a scratch home

Never test on your real budget. A newer version of reeve may upgrade a book, and older versions cannot read it
afterward. Start a server on a scratch home and a port of its own:

```sh
export REEVE_HOME=$(mktemp -d) REEVE_PORT=4700
pnpm --filter @reeve/server dev
# in a second terminal, from apps/web
REEVE_API_PORT=4700 npx vite --port 5700 --strictPort
```

Then open `http://localhost:5700/settings/banks`. Do not use `pnpm dev` for this: it attaches to the server of your real
home.

To set the key without the app, run
`reeve bank credentials --application-id <id> --key-path <file> --redirect-url <url>` with the same `REEVE_HOME`.

The tests never reach the real provider. They run the real client against a stand-in,
`packages/engine/test/fake-enable-banking.ts`, through `REEVE_ENABLE_BANKING_URL`.

## What only a real account can settle

The stand-in follows the provider's documentation, and a bank may not. These questions stay open until someone tries them.

1. Does the registration form accept `https://localhost/reeve`? If it refuses, any `https:` address you control will do.
2. Which Erste and Revolut entries does the list show, and how long a consent do they give? For Erste with an AT IBAN,
   try Austria and the Erste entry. For Revolut, try Austria first, then the country of its IBAN.
3. How far back does the first fetch reach, and how do Revolut's pockets appear? A bank usually gives its longest history
   only in the first hour after the approval.
4. After approving again, do accounts stay linked? This rests on `identification_hash`.
5. What does a fifth fetch in one day answer?
6. Over a week, do `entry_reference` values stay the same at Erste? The design rests on this most. A changing reference
   shows as the same transaction arriving twice.

## Next

:::Links

- [Bank payees](bank-payees.md) How a statement line becomes a shop's name.
- [Bank line provenance](../specs/bank-line-provenance.md) The plan for what reeve does with the lines it keeps.
- [Testing](testing.md) Where a test of bank sync goes.

:::
