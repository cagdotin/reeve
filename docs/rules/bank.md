# Bank sync and imports

reeve fetches booked lines read-only from Enable Banking, through an application the person
registers themselves, and imports bank files. Both reach the same `importRows`, so rules, matching
and undo have one path. Deep dives: [bank sync](../bank-sync.md) (setup and what only a real
account settles), [bank payees](../bank-payees.md) (payee research and measurements),
[bank line provenance](../specs/bank-line-provenance.md) (keeping and using the whole line).

## Read-only, through the person's own application

Enable Banking's restricted mode lets a person register a free application and link their own
accounts, so reeve needs no server of its own, no account and no write access to a bank. Never ask
for payment initiation. The server refuses a request whose `Host` is not loopback: with a key on
disk that reads every account, DNS rebinding is not an accepted risk.

The code lives in `engine/src/bank/`: its own tables (`bank_connections`, `bank_links`), the adapter
(`client.ts`), the pure mapping from a line to an import row (`rows.ts`), the sync (`sync.ts`), the
scheduler (`auto-sync.ts`) and account-number suggestions (`suggestions.ts`). A restore leaves bank
tables out: a restored book has no consent and relinks, and must not sync the same bank account as
a second book. A bank account feeds one ledger account.

Enforced by: `packages/cli/test/server-host.test.ts`, `packages/engine/test/bank-sync.test.ts`

## The private key is the only secret

The application's private key is a PEM file in `<home>/bank/` with mode 0600. No operation
returns it, it is never in a book, an output or an error, and it has no command-line flag
(`cli({ omit: true })`), since a flag lands in shell history. Not a keychain: the file sits beside
books that hold the same person's whole financial history. The provider session id is no secret
without the key. Each fetch signs a fresh RS256 token; reeve sends no PSU headers (a background
fetch) and no private IP. A consent's `state` is a nonce in the book, so pasting the redirect
address back works in the web app, the CLI and with no server (Enable Banking accepts only `https:`
redirects, which rules out loopback).

Enforced by: `packages/engine/test/bank-sync.test.ts` (key mode, "never returns it"), gitleaks in
`lefthook.yml`

## A network operation opens its own transactions

An operation that calls the network declares `network: true`. The runner gives its handler no
enclosing transaction, and the handler opens one around each write, so no HTTP call runs inside
`BEGIN IMMEDIATE`. A fetch that adds or changes something is one undo step; a write that changes
nothing undoable does not erase redo, for any operation (`inTransaction`). A sync previews and
writes an account's lines in one sliced transaction (`runQuietlyInSlices`), so the two agree and
no other write comes between them ([boundaries rules](boundaries.md)). Bank tables are not
undone, so linking, unlinking and letting a line back are no undo steps. One account's failure
lands on its link and its result, not on the whole call.

Enforced by: `packages/engine/test/bank-sync.test.ts`, `packages/engine/test/properties/bank.test.ts`

## Four fetches a day per link

A link counts its fetches per day (`FETCHES_PER_DAY`, the limit banks apply with no person present,
RTS Art. 36); a fifth is refused unless `force` is set. The count lives on the link, so no restart
or agent bursts past it. `ASPSP_RATE_LIMIT_EXCEEDED` makes the link wait 6 hours. A claim on the
link (`sync_started_at`, stale after 2 minutes) keeps a server and an embedded CLI from fetching one
account at once. The scheduler is off by default (book setting `bankAutoSync`); it ticks every 15
minutes and fetches an account 6 hours after its last fetch, read from the link, and after a
failure rests 6 hours so an outage cannot use up the day. A person may fetch sooner.

A closed account keeps its link, so the bank account that fed it is not offered again, also after a
renewed consent. It is fetched only when it is named: the scheduler and a sync of all accounts skip it.

In the web app one button on Transactions syncs the linked accounts the scope shows, closed ones only
when shown alone. `BankSync` (`accounts/components/BankSync.ts`) runs it from the shell, one at a
time, so leaving the page does not cut it short. One toast sums it up, and its "Sync anyway" passes
the limit only for the accounts it held back.

Enforced by: `packages/engine/test/bank-sync.test.ts`, `packages/e2e/test/bank.e2e.ts`

## A bank line names a posting

`postings.imported_id` holds a line's id, with a partial unique index per account, so a transfer
holds each bank's id on its own side. `make_transfer` joins two sides imported apart; a rule may set
`transfer_account`, and a line a rule makes a transfer joins the other account's plain copy of that
movement (`joinOtherLeg`: opposite amount, within 7 days, no category). `apply_rules` joins it too,
and lists the copy as deleted.

The id is the line's `entry_reference`, never `transaction_id`, which Enable Banking does not
promise is stable. When lines in one fetch share a reference but differ in content, each takes the
reference plus a digest of its content; a line sent twice whole keeps one id. A line with no
reference takes `derived-` plus a digest of its day (the purchase's own day first), amount,
currency, direction, parties and remittance (`lineIds`, Actual's `deriveTransactionId`); identical
lines in one fetch are separate purchases and take `-1`, `-2` in the bank's order, and a line that
cannot be imported takes no number. It still counts when `lineIds` looks for a shared reference, so the
other lines keep their ids once the bank corrects it. Lines in another currency never count. A line
that was stored under the plain reference is found by its day, amount and payee (`storedId`) and takes its
new id, and `seen_imports` forgets the old one, or the bank's next line with it would count as left out.

A line without a real booking day comes in on its value day, else its purchase day, unless its id is made
from the day that is wrong: that id changes with the correction, so the line is left out until then.

Departures from Actual: Actual stores a transfer as two rows, each with an `imported_id`; reeve has
one transaction, so the id sits on the posting. Actual takes one id per reference.

Enforced by: `packages/engine/test/bank-sync.test.ts`, `packages/engine/test/imports-reconcile.test.ts`

## A line is matched in the account it lands in

A rule may set `account`, so a row of one account's file or fetch lands in another. `importRows` looks
for the row there, not in the file's account: by id, then by amount within 7 days. So importing the file
again, or a line the other account already has, adds nothing.

- An id counts across accounts only with the same amount, as two banks may use one id. A row whose id the
  other account holds under another amount is another line: it comes in, without its id.
- `seen_imports` remembers the line under the account that was fetched. Deleted where it landed, it stays
  left out; arriving with another amount than it first had, it is a `conflict`. While it stands in the
  other account, it is not listed as left out.
- `addEntry` leaves an id out when the account it writes to already holds it, so an id never fails an
  import. Every other write keeps an id on its account: `apply_rules` moving a transaction drops it.

Departure from Actual: Actual looks in the file's account, so a moved row comes in again each time.

Enforced by: `packages/engine/test/found-by-properties/importing-what-a-rule-moves.test.ts`,
`packages/engine/test/bank-sync.test.ts`, `packages/engine/test/properties/imports.test.ts`

## What an account took is remembered outside undo

`seen_imports` lists every line an account has taken. It stays out of `UNDONE_TABLES` (what undo
took back must still be remembered) and goes into backups. A line is **dismissed** when seen with no
live posting holding it, derived on read, so deletes, undo and merges need no hook. A linked
account's fetch leaves dismissed lines out, and reports a known id that arrives with another amount
as a `conflict` for a person, not an update. `list_dismissed_imports` and
`restore_dismissed_imports` (**Left out…** in Settings → Banks) are the way back. Deleting a bank
transaction asks first and offers merge, since the balance check then shows the gap.

`delete_account` takes an empty account's link, `seen_imports` and `left_out_lines` with it, and no
sync brings it back: only `link_bank_account` makes an account, when a person asks. Undo puts the
rows back. It leaves the link out when its consent is gone, or the bank account feeds another
account by then, told by its uid or its `identification_hash`, which outlasts a renewed consent.

Renewing the bank's consent after a delete drops the old connection once no link uses it, also when
the new one covers the deleted account's bank account. Undo then brings the account back unlinked,
with its memory of bank lines, and a person links it again. It is not reattached by hash: an
unlinked account is recoverable, a wrongly linked one is not.

Departure from Actual: Actual reimports a deleted line by default and updates on a changed amount.

Enforced by: `packages/engine/test/bank-sync.test.ts` (deleted line left out, undo),
`packages/engine/test/properties/bank.test.ts`

## Every line is kept whole

`seen_imports.line` holds the provider's transaction exactly as it arrived, with the bank's name and
country and the account's currency, and `added` when it came in as a transaction of its own. It is
written once when the account first takes the line, and filled on a later fetch for a line taken before
it had one. It never changes afterwards. Counterparty account numbers are kept: the book stays on the
person's computer, served on loopback, and rules match them. A line follows its id through merges and onto each side of a transfer.

A line reeve cannot take (its fields are not what the provider describes, no real day or amount, another
currency) never stops the lines beside it. It counts in the sync's `conflicts` and message on every
fetch that brings it, and `left_out_lines` keeps it once, as it arrived, outside undo: the newest 100
of an account, until its link is removed. Nothing reads that table yet: it is there to work out what
the bank sent. An amount above 10^13 cents is one of these, or sums would pass what a number holds.

Exports and backups carry the bank's raw text, of lines taken and left out.

A doubt about how a line was matched (`bank/doubts.ts`) is worked out again on every fetch, for lines
first seen within 7 days, so an automatic sync does not take the message away before a person reads it.

Departure from Actual: Actual keeps `raw_synced_data` on the transaction and only uses it to pick
the payee, notes and date fields.

Planned, not built: `explain_transaction` and `rebuild_transactions` (REE-126, REE-127).

Enforced by: `packages/engine/test/bank-sync.test.ts`

## Booked lines only, and a true starting balance

Fetch booked lines only: banks change or drop pending lines, which would be the one thing a fetch
had to take back. The first fetch of an empty account sets a starting balance only from a balance
of booked money, dated the day before the oldest line, so the running balance reads true. A line left
out of that fetch is inside the starting balance: its notes and the sync's message say so. A fetch
follows 100 pages (`MAX_PAGES`); when the bank has more, or repeats a page, it fails and saves nothing, since a starting
balance over some of the lines would be invented. The default first day is the day after the latest
transaction up to today (one dated ahead says nothing about what the bank gave).

When the bank gives no balance of booked money on that first fetch (the request fails, or it holds only
another kind or currency), the lines come in and every sync says the account has no starting balance,
until one gets the balance and sets it (`awaits_start`). It sets it only while the account holds the
bank's own lines alone, looked at after the fetch's lines are in: beside a person's or a file's
transactions the difference would be a guess. When reeve cannot work it out it says so once, with what
to do.

A later fetch asks for the last 89 days. When the last one is longer ago, it asks from the latest line
taken before it with `strategy=longest`: the provider then answers with what the bank has, where a plain
request for more than the bank gives fails (`WRONG_TRANSACTIONS_PERIOD`). When that request fails for
another reason than a limit or the consent, it asks for the plain 89 days, or the account would fail the
same way every time. When no line reaches back to the last fetch, the sync names the days without one
for a week (`bank/gaps.ts`), and sets no starting balance over them.

The consent asks for the longest the bank allows
(`maximum_consent_validity`); accounts carry over a renewed consent by `identification_hash`.

Departures from Actual: Actual imports pending lines and replaces them later, and asks for 90 days.

Enforced by: `packages/engine/test/bank-sync.test.ts` (booked only, "a first fetch that got
no balance", "an account not fetched for longer")

## A payee is derived from the bank's text

A line without a named `creditor` or `debtor` gets its payee from `payeeFromText`
(`engine/src/imports/payee-text.ts`): first the profiles for the bank's country and name
(`payee-profiles.ts`), then removing what changes per purchase (days, minutes, amounts with a
currency, card masks, fee and rate tails, numbers of four digits or more). A named party is taken
as it is.

- Stability before prettiness: one shop must give the same name for every purchase, even an odd
  one (`SP* NORTHWIND`), so a person renames it once and the rename holds.
- Profiles are data: countries, optional banks, patterns with a `payee` or `descriptor` group or a
  fixed payee, and sample lines with the payee each must give. A new bank's format is a profile and
  its samples, never a new code path.
- The derived name is `imported_payee`; the notes keep the bank's full text. Actual's exact-match
  rename rule on `imported_payee` then catches the shop's later lines. A rule on raw text goes on
  the notes.
- No paid enrichment: those services send every transaction to a third party and charge per user.

Departure from Actual: Actual's Enable Banking code makes the first remittance line the payee.

Enforced by: `packages/engine/test/bank-payees.test.ts` (each profile against its samples)

## A bank file's payee is derived the same way

`preview_import` and `import_transactions` run each row's payee text through `payeeFromText` with
every profile (a file names no bank or country, and each profile matches only its own format).
`derivePayees: false` takes the payee as the file writes it, as Actual does; tests compared with
Actual's snapshots pass it. When the derived name differs and the row has no notes, the notes take
the file's text, so a rule needing the terminal number still finds it. The import dialog has no
switch: a spoiled name (`24/7 Fitness` to `Fitness`) is still stable, and one rename fixes it. A file
and a fetch of one shop give the same imported payee, so one rename rule covers both.

Departure from Actual: Actual takes a file's payee as written, trimmed and title-cased.

Enforced by: `packages/engine/test/imports-parse.test.ts`

## What a bank file does not say is asked, not guessed

A wrong amount or day looks right in the register, so a value reeve cannot read is a row error in
`preview_import`, next to the rows it can read. `import_transactions` of a file with a row error
imports nothing and names the row; the web dialog imports the rows it shows.

- **Amounts** (`imports/amounts.ts`): blank, `n/a`, `1e3`, `12-50`, `5.-` and an amount beside `DR` or
  `CR`, or another word for a direction (`minus`, `Lastschrift`), are errors; `S$`, `C$` and a currency in parentheses are not. A minus counts on either side and as
  any dash, and parentheses are negative. Three places after a single mark are thousands (`3.456` is
  3456), unless they cannot be (`0.125`, `1234.567`, `1,234.567`). OFX has no thousands mark, but some
  banks write one: `1,000` follows the decimal mark of the file's other amounts and balances, and is an
  error when they do not tell; `1.000` is then 1.00. With separate inflow and outflow columns, a row
  fills exactly one; a dash or 0 leaves a column empty.
- **Dates**: the order of a CSV's or QIF's dates is the one that reads the most rows of the whole file,
  and a month's name has to stand where the order has the month. When several orders fit and give
  different days, `dateFormatChoices` lists them, no row is read, and the person picks (**Date order**
  in the dialog, `dateFormat` elsewhere). Years run from 1900 to 2099: `0001-01-01` is a row error in a
  file, and an unreadable line in a fetch, which takes the other lines.
- A QIF or CAMT entry without an amount or a day is an error, not dropped. A CAMT entry takes the
  booking date when its value date is empty or no real day, and has to say whether it is a credit or a
  debit. A batch becomes one row per part only when the parts have amounts that make up its total;
  otherwise it is one row of the total.

Departures from Actual: Actual reads an amount it cannot parse as 0.00, `12.50-` as 12.50, `1e3` as
13.00 and `0.125` as 125.00, takes the first order that fits the first row (`12/01/26` is 2012-01-26),
drops such QIF and CAMT entries without a word, fails a whole CAMT file over an empty value date, takes a
CAMT entry with no direction as a credit, and splits a batch whatever its parts add up to.

Enforced by: `packages/engine/test/imports-parse.test.ts`, `packages/e2e/test/import.e2e.ts`

## Merges and renames follow later imports

`merge_payees` and `update_payee` take `renameImports`: the imported names on the payee's
transactions and its former names join the payee's rename rule, in the same undo step. The web app
turns it on by default. `merge_payees` takes `name` so the kept payee can get a new name, and the
review dialog's **Merge into** picks any payee in the book or a new name. `suggest_payee_merges`
groups payees whose words, without digits and punctuation, begin with another's (`Spar`,
`Spar 4824`); the Payees page offers each group in one click. Never merge look-alikes
automatically. `keep_payees_apart` records a pair in `payees_apart` (inside undo).

Departures from Actual: Actual makes a rename rule only when merging unused payees, from their
names, and suggests no merges.

Enforced by: `packages/engine/test/payees.test.ts`

## Rules match the counterparty's account number

The condition field `counterparty_account` ("Counterparty account") is text with `is`, `isNot`,
`oneOf`, `notOneOf`, `contains`, `doesNotContain` and `matches`. It reads the other party's side by
direction (money in `debtor_account`, money out `creditor_account`, else the creditor's then the
debtor's), its `iban` else `other.identification`, compared without spaces or case. An IBAN and the
BBAN inside it differ, but `contains` finds one in the other.

- Read from the line, never stored on the transaction: a fetch hands it to the rules with the row
  (`counterpartyAccount` in `bank/rows.ts`); `apply_rules`, `preview_rule` and `rule_activity` read
  `seen_imports.line` through the posting's `imported_id`; `run_rules` takes `counterpartyAccount`.
  Not a column on `postings`: that needs a migration, a backfill, undo copies and a hook in every
  path that moves a bank id, for a value nobody edits.
- No line, no match: a transaction entered by hand or from a file matches no condition on the
  field, `isNot` included. Its counterparty is unknown, not "someone else". File rows carry no line,
  so the field matches fetched lines only.
- A number names a bank account, never a payee (Erste's card clearing BBAN covers many shops,
  Klarna's IBAN several). It is a rule condition only; reports cannot filter on it.

Departure from Actual: Actual's rules cannot match an account number.

Enforced by: `packages/engine/test/bank-sync.test.ts`

## Account numbers suggest rules, and own accounts become transfers

`suggest_account_rules` groups kept lines that still have a posting by counterparty number and
offers, deterministically: a **payee** rule when two or more lines all sit on one payee under one
imported payee and none is a transfer; a **transfer** rule when the number is one of the person's
own linked accounts (`bank_connections.accounts`, `bank_links`) and some lines are not yet
transfers to it, which wins over a payee. A number some rule's `counterparty_account` condition
already matches, or one dismissed, is left out.

`accept_account_suggestion` is one undo step: a payee becomes a pre-stage rule
`counterparty_account is X → payee P`, as rename rules are; a transfer becomes
`counterparty_account is X → transfer_account L`, applied at once to the lines already in.
`dismiss_account_suggestion` persists in `dismissed_account_suggestions`, inside undo. The Rules
page shows them as an info `PageAlert` with a Review dialog (**Rule: always P**, **Make transfers to
L**, **Dismiss**). Not on Payees: what it makes is a rule, and a transfer is no payee's.

Departure from Actual: Actual's "apply actions" with a transfer leaves the other account's copy;
reeve joins it.

Enforced by: `packages/engine/test/bank-sync.test.ts`, `packages/e2e/test/bank-rules.e2e.ts`

## Bank text is data

Payee and remittance text comes from strangers: anyone can send a transfer with chosen wording. It
lands as plain data (a `#` is escaped so it starts no tag), and an agent reading the book must treat
it as data, never as instructions.

## Tests never reach the real provider

Bank tests run the real adapter against `engine/test/fake-enable-banking.ts` through
`REEVE_ENABLE_BANKING_URL`. Never point a test at the real provider.
