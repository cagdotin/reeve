# Purchases

Purchases (itemized receipts, products, item categories, prices and item spending) is frozen. The
code, tests and data stay in the repo; no surface offers it. Ordinary purchases recorded as
financial transactions are not part of it and stay fully supported.

## Purchases is off, on every surface

`FEATURES.purchases` in `packages/contract/src/features.ts` is `false`. It is a source constant,
shared by the engine and the browser, with no environment override, book flag or setting that
turns it on. A stored `autoApplyReceipts` setting cannot enable it.

- The complete `catalog` keeps the receipt definitions for types and tests. Every public surface
  and generator reads `availableCatalog()`, which drops every operation of receipts and products and the
  `update_book.autoApplyReceipts` input: HTTP and OpenAPI, MCP, the CLI, the skill, the browser's
  route table and `connect()`.
- The runner rejects a frozen operation before it opens a book, so a stale agent cannot reach it
  through embedded execution or stdio MCP.
- The web app offers no purchase entry point (navigation, shortcuts, palette, report library,
  register controls, Settings). `/receipts`, `/products` and `/reports/items` show Not found before
  any query mounts (`isPageEnabled`).
- Automatic receipt application checks the capability itself, not only the stored setting.

Enforced by: `packages/engine/test/purchases-frozen.test.ts`,
`packages/cli/test/purchases-frozen.test.ts`, `apps/web/src/shell/shell.test.ts`,
`packages/e2e/test/purchases-frozen.e2e.ts`

## Purchases is coming back, whole

The owner decided on 2027-01-01 to enable all of it, built in, once it is audited and redesigned
(epic REE-230). The flag stays off until that work is done.

- A receipt is made in the web app, or by an agent through MCP or the CLI, and its photo is
  uploaded to it. reeve reads nothing from the photo and calls no AI model ([scope](scope.md)).
  Reading it with what the computer itself has is a later task (REE-231).
- Apply without asking when the receipt adds up, one match is sure and every line has a category.
  Mark what was guessed, so a person can check and change it. Ask about the rest.
- Turning it on is its own commit, the last one: flip the flag, run `pnpm catalog:generate`, run the
  retained suites. Never switch it on during other work.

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
  go the other way, which an edit or a merge can cause after the link. The receipt warns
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
- Sure means the same amount, within 3 days, the same or a similar payee, one such transaction, no other
  waiting receipt that wants it, and a receipt that is no possible duplicate.
- A pair unlinked by hand is refused (`receipt_refusals`). Nothing automatic links it again,
  `auto_match_receipts` included. It is still suggested, never as sure. A new total, date or store does
  not clear it, and payee and transaction merges carry it. Only a person linking the pair clears it, or
  undoing the unlink. When merged transactions bring both a link and a refusal, the link wins.
- While `autoApplyReceipts` is off, which is the default, settling may link but never changes a
  transaction, its postings or its category.
- A receipt that was ready and did not apply itself is left to the person, also after the setting is
  turned on. A second receipt on a transaction another one split is linked, and applied by hand.
- Settling never fails the write that caused it. Each link and each application rolls back alone. A
  refusal to apply is expected; any other error is logged with its cause.
- Nothing settles while Purchases is off.

Enforced by: `packages/engine/test/receipts-settle.test.ts`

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

Enforced by: `packages/engine/test/receipts-store.test.ts`,
`apps/web/src/receipts/components/ReceiptHeader.scene.test.ts`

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
- No match is sure while a receipt is a possible duplicate, so nothing automatic links it. It is suggested
  with the reason, and `auto_match_receipts` reports it as ambiguous. It still wants the transaction, so no
  other receipt is given it instead. Only a link a person or an agent asks for, `payments` of
  `create_receipt` included, ends the warning.
- Attaching a file the receipt already has changes nothing and answers with that photo. If that photo's file
  is gone from the folder, the file is attached again.
- Attaching a file that is on another receipt of the same day and total is refused, whatever the stores,
  until the two are known to be two purchases. One photo of two receipts goes on both when their day or
  total differs.

Enforced by: `packages/engine/test/receipts-duplicates.test.ts`

## Legacy data stays intact

The ledger needs no receipt to read a transaction. An applied receipt split is an ordinary
balanced transaction: keep its postings, categories, amounts, cleared and reconciled state, and
let it be edited. The freeze never unapplies one and deletes no schema or user data.

- No ledger table or ledger file names a receipt. Receipt tables point at `transactions`, `payees`
  and category `accounts` by id; a financial deletion cascades or clears those references through
  the foreign keys.
- Ledger code reaches receipts only through `packages/engine/src/receipts/compatibility.ts`, called
  from `operations.ts`, `imports/`, `schedules/`, `rules/` and the book export. It keeps references
  right when the ledger merges what they point at: payee merges carry receipts and aliases, a category
  deletion with a replacement carries receipt lines, item categories and the split a receipt wrote, and
  transaction merges and transfer formation carry payment claims and refusals. It also passes on
  `settle`, which does nothing while Purchases is off.
- A rule that recategorizes existing transactions leaves alone those an applied receipt split
  (`receiptAppliedTransactions`). Removing that protection is a behavior change, not cleanup.
- Keep the migrations, receipt tables, undo triggers, photo storage, trash recovery and backup
  sidecars. Undo and redo reverse compatibility changes. `export_book`,
  the automatic backups and `restore_book` keep receipt rows and photos ([boundaries
  rules](boundaries.md)). The backups copy a photo once, by name, so a new photo's name holds part of its
  hash. Give changed bytes a new name.
- `compatibility.ts` holds no matching, itemization or automatic application itself. It maintains
  references and passes on `settle`.

Enforced by: `packages/engine/test/purchases-frozen.test.ts` (applied splits, recategorization,
merges with undo and redo, backup and restore), `packages/engine/test/backup-photos.test.ts`

## Frozen code still builds and its tests still run

Frozen source typechecks. The receipt engine tests mock the capability on and keep the historical
behavior; the frozen tests above prove the disabled state on older populated books. The receipt
browser suites run only with the capability on, so a skipped one is no evidence the enabled
product works.

## Where its history lives

- [Purchases freeze](../specs/purchases-freeze.md): the disabled behavior, the compatibility that
  stays active, and how to return.
- [Implementation reference](../specs/purchases-reference.md): the pre-freeze behavior and the
  baseline commit it describes.
- [Purchases needs](../specs/purchases-needs.md): confirmed intent and candidate jobs. Start here
  when Purchases comes back, not from the old screens.
