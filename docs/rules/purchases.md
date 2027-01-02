# Purchases

Purchases is itemized receipts, products, item categories, prices and item spending. It is built in and
always on, like every other part of reeve: there is no flag, and no surface leaves it out.

A receipt is made in the web app, or by an agent through MCP or the CLI, and its photo is uploaded to it.
reeve reads nothing from the photo and calls no AI model ([scope](scope.md)). Reading it with what the
computer itself has is a later task (REE-231). Apply without asking when the receipt adds up, one match is
sure and every line has a category. Mark what was guessed, so a person can check and change it. Ask about
the rest.

## Every surface offers it

- Its operations are in the one `catalog` ([boundaries rules](boundaries.md)), so HTTP, OpenAPI, MCP, the
  CLI and the skill have them by themselves. The MCP instructions and the skill also say how to add a receipt.
  Pi's `POLICY` names each one ([pi rules](pi.md)).
- The web app has Purchases in its navigation, with Receipts and Products as its tabs, item spending in the report
  library, both lists in the palette with "New receipt" and "New product", the receipt mark and menu on each
  register row, and "Apply receipts automatically" in Settings.
- `autoApplyReceipts` is off until a person turns it on for a book.

Enforced by: `packages/cli/test/purchases-surfaces.test.ts`, `apps/pi/src/policy.test.ts`,
`apps/web/src/shell/shell.test.ts`, `packages/e2e/test/findability.e2e.ts`,
`packages/engine/test/receipts-auto-apply.test.ts` ("is off by default")

## A receipt and a product are made in the pane

- New receipt takes the store, the day, the total and the photos in one go. It opens from Receipts, the
  palette, and "Attach receipt…" on a register row, which starts it from that transaction.
- Creating makes the receipt first and then attaches the photos one by one. A refused photo undoes nothing: the
  receipt and the other photos stay, and one message names each refused file with its reason. Attaching
  several files on the receipt page does the same. A full-page receipt stays a page.
- The filters of both lists are in the address (`receipts/search.ts`, `products/search.ts`), so a check or a
  badge is a plain link. The typed search, the sort and the number of rows are not. A link clears the typed
  search. The page's own filters keep it and replace the history entry.
- `?new=yes` opens the pane once and is then dropped from the address.

Enforced by: `apps/web/src/receipts/search.test.ts`, `apps/web/src/products/search.test.ts`,
`apps/web/src/receipts/components/NewReceipt.story.test.ts`, `apps/web/src/receipts/photos.test.ts`,
`packages/e2e/test/receipts.e2e.ts`

## A receipt reads as a document beside its photo

- On the left: total and day, notes, the checks in one row, what paid it, the lines. On the right, staying in view while
  the lines scroll: the photo, and under it the sums with the adjustments. A long receipt never pushes a check, a sum or
  a note out of sight. When narrow, the right side goes between what paid it and the lines.
- The photo gives up height so the sums under it fit the window.
- Lines are text. Only the category is picked in place, and "Categorize all as…" gives every line without one the
  same. Clicking a line opens the rest in the pane, as "Edit" does for the store, day, time, total and notes.
- What is wrong is a strip at the top with what fixes it ([pane and alert rules](panes-and-alerts.md)). The
  checks only say what passed and what is open. An empty receipt has neither checks nor sums.
- A payment reeve linked says "Linked by itself" after its day and account, and its menu adds "Confirm link"
  to "Unlink". Confirming takes the words away. A payment linked by a person, or before reeve kept who, says nothing.
- The list and the page draw no chart. The list says one status per receipt: the next thing to do, or Finished.
- A transaction's pane has a Receipt section: its photo, first lines and state, a link to the page, and "Attach…".

Enforced by: `apps/web/src/receipts/progress.test.ts`, `apps/web/src/receipts/overview.test.ts`,
`apps/web/src/receipts/components/ReceiptsPage.story.test.ts`, `packages/e2e/test/receipts.e2e.ts`

## Products are a list, and one product reads like a receipt

- The list has no chart and no totals: open problems as strips, then rows, the latest bought first, over all time.
  Another way to look at products is a filter or a column of this list, not a card above it.
- A price change compares only with the same store: another store's price is not the same price moving. The list
  compares with the purchase before, and `product_activity` can also take the average.
- On one product's page, on the left: the latest price, where it was cheapest lately, the price over time, the purchases. On
  the right: stores, details, names on receipts. When narrow, the right side goes before the purchases.
- A store has one color on the page, in the chart, the stores and the purchases, whatever the range shows.
- A product bought on one day has a sentence instead of a chart. Details name only what is filled in.

Enforced by: `apps/web/src/products/products.test.ts`, `apps/web/src/products/prices.test.ts`,
`packages/engine/test/product-activity.test.ts`, `packages/e2e/test/products.e2e.ts`

## A receipt can be paid outside the book

`paidOutside` (`cash` or `elsewhere`) says no transaction here will pay it. Such a receipt is finished once it adds up
and its lines have categories. Nothing matches it, and it wants no transaction. Linking a payment clears it.

Enforced by: `packages/engine/test/receipts-matching.test.ts`, `packages/engine/test/receipts-settle.test.ts`

## One operation changes a whole receipt or product

- `create_receipt` and `update_receipt` take the whole receipt: header, lines, adjustments. An update
  names only what changes: a line or adjustment with an id is changed, one without is added, and
  `removeLines` and `removeAdjustments` name what goes. `update_product` does the same with `aliases`
  and `removeAliases`.
- Each call is one undo step. When one part is refused, nothing of the call is kept.
- Several products: `update_products` sets the same fields on all of them, `delete_products` deletes
  them. One undo step each.
- `get_receipt` answers with the photos and payments, `get_product` with everything about one product:
  aliases, kinds, totals, stores and price history. Do not add an operation that reads one part of them.
- The history is the latest 100 purchases unless `limit` says otherwise, because it grows with every
  purchase. `from`, `to` and `limit` narrow only the history: totals and stores count every purchase.

Enforced by: `packages/engine/test/receipts.test.ts`,
`packages/engine/test/receipts-products.test.ts`, `packages/cli/test/json-files.test.ts`

## What applying a receipt may change

- Applying never invents money. A plan is refused when receipts claim more than the transaction, or
  go the other way. An edit or a merge after the link can cause either. The receipt warns
  (`overclaimed`).
- An applied receipt is settled. Applying keeps each line's budget category on the line
  (`applied_category_id`), so a later change to an item category or a product reaches only receipts
  not applied yet. Giving the line another product, item category or budget category clears it.
- Automatic application never replaces a split a person made. A split is the receipt's own only while
  it is exactly what automatic application wrote last, part by part: category, amount and memo
  (`receipts.auto_applied_split`). Once anything else changes it, or when nothing is stored, as on
  older receipts, only a person can replace it, by applying by hand.
- `apply_rules` and a saved rule keep the categories of a transaction a receipt was applied to. The
  rest of the rule still runs.

Enforced by: `packages/engine/test/receipts-matching.test.ts`,
`packages/engine/test/receipts-auto-apply.test.ts`,
`packages/engine/test/receipts-settle.test.ts`,
`packages/engine/test/product-activity-truth.test.ts`,
`packages/engine/test/properties/receipts.test.ts`

## A receipt settles when it or its transaction arrives

Settling links a waiting receipt to its one sure transaction, then applies it if `autoApplyReceipts` is
on. It runs inside the write that caused it: one undo step, and the answer shows the result.

- What arrives: a receipt created or given a header field by `update_receipt`; a transaction created, duplicated,
  edited, imported, fetched, posted by a schedule, kept by a merge or changed by `apply_rules`; the
  transactions of a payee that was renamed or merged into another. Editing a receipt's lines, and
  deleting anything, links nothing. A receipt's own store moving in a payee merge is no arrival.
- Every import and bank sync also tries every waiting receipt again, old ones included.
- Sure means all of these (`scoreMatch`):
  - exactly the same amount;
  - booked from 1 day before to 3 days after the receipt, or 5 after when the bank's text holds the purchase's day;
  - a similar payee or printed name, a payee that paid this store before, or a time in the bank's text within 15 minutes
    of the receipt's;
  - no other such transaction, unless this one's time is closer by 5 minutes or more;
  - no other waiting receipt that wants it, and a receipt that is no possible duplicate.
- A day in the bank's text that is not the receipt's rules the pair out as sure. The suggestion stays.
- A pair unlinked by hand, or a suggestion answered with "Not this one", is refused (`receipt_refusals`). Nothing automatic links it again,
  `auto_match_receipts` included. It is still suggested, never as sure. A new total, date or store does
  not clear it, and payee and transaction merges carry it. Only a person linking the pair clears it, or
  undoing the unlink. When merged transactions bring both a link and a refusal, the link wins.
- Each link keeps who made it (`receipt_payments.linked_by`, `linkedBy` of a receipt's payments): `person`, or an
  agent, when the pair was named (`link_receipt_payment`, `payments` of `create_receipt`,
  `apply_receipt_to_transaction`), and `reeve` when reeve picked it. `auto_match_receipts` is `reeve` also when a person
  presses the button: nobody looked at the pairs. Null is a link from before the column: unknown, never taken for
  reeve's.
- `link_receipt_payment` on a pair that is linked already confirms it: it becomes `person`. Applying does not. A transaction merge keeps the record. When it
  joins two links of one receipt, `person` wins, then unknown.
- While `autoApplyReceipts` is off, which is the default, settling may link but never changes a
  transaction, its postings or its category.
- A receipt that was ready and did not apply itself is left to the person, also after the setting is
  turned on. A second receipt on a transaction another one split is linked, and applied by hand.
- Settling never fails the write that caused it. Each link and each application rolls back alone. A
  refusal to apply is expected; any other error is logged with its cause.

Enforced by: `packages/engine/test/receipts-settle.test.ts`, `packages/engine/test/receipts-matching.test.ts`,
`packages/engine/test/receipts-older-book.test.ts`

## A receipt takes the payee of what paid it

A receipt keeps the store's name as printed (`receipts.printed_store`) beside its payee. Receipts from
before the column have their payee's name there.

- Linking a payment, by hand or by itself, gives that one receipt the transaction's payee when the
  receipt's payee is still just its printed name and the two names are similar, as matching measures it.
  The store's other receipts never move: look-alikes are not merged ([bank rules](bank.md)).
- A receipt keeps its store when it was picked or corrected to another name, already moved, is already
  paid by a transaction of its own payee, or has no payee, and when the two payees were kept apart. Only
  the transaction's payee counts, not the bank's text: a REWE receipt paid through PayPal stays REWE's.
- The products remembered for the receipt's lines are copied to the new payee. When the old payee has no
  receipt left and nothing else uses it (`isPayeeUsed`), the rest moves too and the payee is deleted.
- `payee` and `payeeId` only mean the payee, and the id wins. `printedStore` only means the printed text and
  never decides the payee.
- On create, a name finds the payee of the latest receipt printed so, then the payee of that name, else
  makes one. Left out, `printedStore` is that name. Given, `payee` is only the payee's name.
- On update, the name of the receipt's own payee changes nothing. Any other, its printed name included, is
  a correction: the payee of that name, then that of the latest other receipt printed so with another
  payee, else a new one. What else the update holds makes no difference.
- Sending back what `get_receipt` answered changes nothing.
- A correction, typed or by id, keeps the printed name, so it teaches the next receipt. Null for the payee
  clears it and the printed name, unless a name or an id is given beside it.
- Whenever aliases move or are copied to another payee, what that payee already remembers of a text or a
  code wins.
- It is part of the linking write, so one undo reverses it. Unlinking, or changing how much a payment
  pays, does not move the store.

Enforced by: `packages/engine/test/receipts-store.test.ts`, `apps/web/src/receipts/receipt-draft.test.ts`

## What is remembered of a product

Remembering a product for a line replaces the product remembered before for the same store, text and
code, and keeps the line's pack size with it. A pack size given later is remembered too.

"Not that product" is remembered as well, as a rejected alias: `notProductId` of `assign_line_product` for
a line's own text, `aliases` with `rejected` of `update_product` for any text. It is not suggested for that
text again. A line that has the product loses it.

Enforced by: `packages/engine/test/receipts-products.test.ts`

## A photo is what its bytes say, and its file is named after them

The first bytes decide the kind, never the name: JPEG, PNG, WebP, GIF, HEIC, TIFF or PDF. Anything else
is refused: an SVG can carry a script, and photos are served from the app's own origin.

The file's name holds part of the stored file's SHA-256 before its own name, so two photos called
`image.jpg` never share a file, also in the trash. Photos attached by older versions keep their names
without it.

Enforced by: `packages/engine/test/receipts-photos.test.ts`,
`packages/engine/test/receipts-photo-conversion.test.ts`

## A HEIC or TIFF photo is kept as a JPEG

Browsers do not show HEIC or TIFF, so attaching one stores a JPEG made by macOS's `sips` and does not
keep the original. Every other kind is stored as it came.

- `sha256` is the hash of the stored file. `upload_sha256` is the hash of the bytes that were uploaded.
  They differ only for a converted photo. Compare `upload_sha256` to recognize the same upload, since
  converting one file twice may give different bytes.
- Conversion happens before the book's write turn, so other changes do not wait for it. The receipt is
  checked before it and again in the write.
- Without `sips`, and for a damaged or cut file or a TIFF of several pages, attaching is refused with
  what to do, and nothing is kept.
- A HEIC or TIFF stored before this shows as a link to its file.

Enforced by: `packages/engine/test/receipts-photo-conversion.test.ts`,
`apps/web/src/receipts/measures.test.ts`

## A photo's file follows its row

Deleting a photo, undoing an attach or redoing a delete moves the file to the book's `.trash`, and
bringing the row back brings the file back. A trashed file is removed by a later attach or delete, once
no undo or redo step names it. Undo has happened once its rows are changed: a file that cannot be moved
then is logged, and undo still answers `done`.

Enforced by: `packages/engine/test/receipts-photo-conversion.test.ts`,
`packages/engine/test/receipts-photos.test.ts`

## The same receipt added twice is warned about

A receipt is a possible duplicate of another with the same day, the same total (not zero) and the same store,
or when one of the two has no store. Stores are the same when their payees are, or when a payee's name or a
printed name is similar to one of the other's, as matching measures it. It is worked out on every read
(`duplicates`), never stored.

- It is only a warning: nothing is hidden, deleted or left out of item spending, and adding such a receipt
  succeeds.
- Two receipts are two purchases, and the warning ends, when both have payments and share no transaction,
  or when both are paid in full. Paid in full does not count while a transaction they share is claimed for
  more than it is, which a merge can cause.
- Payments settle it only when reeve did not make every one of them. So a copy added with a wrong day, linked by
  itself and corrected later, is warned about. Confirming the payment of either receipt ends that warning. A link by a
  person, or from before reeve kept who linked, on either receipt is enough.
- No match is sure while a receipt is a possible duplicate, so nothing automatic links it. It is suggested
  with the reason, and `auto_match_receipts` reports it as ambiguous. It still wants the transaction, so no
  other receipt is given it instead. Only a link a person or an agent asks for, `payments` of
  `create_receipt` included, ends the warning.
- Attaching a file the receipt already has changes nothing and answers with that photo. If that photo's file
  is gone from the folder, the file is attached again.
- Attaching a file that is on another receipt of the same day and total is refused, whatever the stores,
  until the two are known to be two purchases. One photo of two receipts goes on both when their day or
  total differs.
- That refusal has two texts. `message` names receipts by id, for agents and the CLI to act on.
  `userMessage`, which the web app shows instead, names the other by store, day and total in the book's
  formats, and has no id.

Enforced by: `packages/engine/test/receipts-duplicates.test.ts`

## The ledger needs no receipt

An applied receipt split is an ordinary balanced transaction: its postings, categories, amounts, cleared
and reconciled state are the ledger's, and it can be edited like any other. Deleting the receipt leaves it.

- No ledger table or ledger file names a receipt. Receipt tables point at `transactions`, `payees`
  and category `accounts` by id. A financial deletion cascades or clears those references through
  the foreign keys.
- Ledger code reaches receipts only through `packages/engine/src/receipts/compatibility.ts`, called
  from `operations.ts`, `imports/`, `schedules/`, `rules/` and the book export. It keeps references
  right when the ledger merges what they point at: payee merges carry receipts and aliases, a category
  deletion with a replacement carries receipt lines, item categories and the split a receipt wrote, and
  transaction merges and transfer formation carry payment claims and refusals. It also passes on
  `settle`. It holds no matching, itemization or automatic application itself.
- A rule that recategorizes existing transactions leaves alone those an applied receipt split
  (`receiptAppliedTransactions`).
- Undo and redo reverse all of it. `export_book`, the automatic backups and `restore_book` keep receipt
  rows and photos ([boundaries rules](boundaries.md)). The backups copy a photo once, by name, so a new
  photo's name holds part of its hash. Give changed bytes a new name.

Enforced by: `packages/engine/test/receipts-ledger-changes.test.ts`,
`packages/engine/test/backup-photos.test.ts`

## Opening an older book changes no transaction

A book from before Purchases returned has receipts, lines, products, aliases, item categories and photos
named like `1-img-9789.jpg`, and often no payments. Opening it migrates it and links or applies nothing, also
when `autoApplyReceipts` was left on in it. What it knows still works: its aliases name products on new
receipts, its photos show under their old names, and its receipts are linked at the next import or sync, or when a
person asks.

Enforced by: `packages/engine/test/receipts-older-book.test.ts`,
`packages/engine/test/receipts-photo-conversion.test.ts`, `packages/engine/test/receipts-store.test.ts`

## Where its history lives

- [Implementation reference](../specs/purchases-reference.md): how it worked before it was hidden for a
  while, and the commit that describes.
- [Purchases needs](../specs/purchases-needs.md): confirmed intent and candidate jobs.
