# Purchases

Purchases (itemized receipts, products, item categories, prices and item spending) is frozen. The
code, tests and data stay in the repo; no surface offers it. Ordinary purchases recorded as
financial transactions are not part of it and stay fully supported.

## Purchases is off, on every surface

No surface offers Purchases, because `FEATURES.purchases` in `packages/contract/src/features.ts` is
`false`. It is a source constant that the engine and the browser share. No environment override, book
flag or setting turns it on. A stored `autoApplyReceipts` setting cannot enable it.

- The complete `catalog` keeps the receipt definitions for types and tests. Every public surface
  and generator reads `availableCatalog()`, which drops every receipt operation and the
  `update_book.autoApplyReceipts` input. Those surfaces are HTTP and OpenAPI, MCP, the CLI, the skill,
  the browser's route table and `connect()`.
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

Keep the flag off until Purchases is audited and redesigned (epic REE-230). On 2027-01-01 the owner
decided to enable all of it, built in, once that work is done.

- A receipt is made in the web app, or by an agent through MCP or the CLI, and its photo is
  uploaded to it. reeve reads nothing from the photo and calls no AI model ([scope](scope.md)).
  Reading it with what the computer itself has is a later task (REE-231).
- Apply without asking when the receipt adds up, one match is sure and every line has a category.
  Mark what was guessed, so a person can check and change it. Ask about the rest.
- Turning it on is its own commit, the last one. Flip the flag, run `pnpm catalog:generate`, and run the
  retained suites. Never switch it on during other work.

## What applying a receipt may change

- Applying never invents money. A plan is refused when receipts claim more than the transaction, or
  go the other way. An edit or a merge after the link can cause either. The receipt warns
  (`overclaimed`).
- An applied receipt is settled. Applying keeps each line's budget category on the line
  (`applied_category_id`), so a later change to an item category or a product reaches only receipts
  not applied yet. Giving the line another product, item category or budget category clears it.
- Automatic application never replaces a split a person made, whether before the receipt was linked
  or after it was applied. It replaces only a split the receipt itself wrote. A person can still
  apply by hand.
- `apply_rules` and a saved rule keep the categories of a transaction a receipt was applied to. The
  rest of the rule still runs.

Enforced by: `packages/engine/test/receipts-matching.test.ts`,
`packages/engine/test/receipts-auto-apply.test.ts`,
`packages/engine/test/product-activity-truth.test.ts`,
`packages/engine/test/properties/receipts.test.ts`

## What is remembered of a product

Remembering a product for a line replaces the product remembered before for the same store, text and
code, and keeps the line's pack size with it. A pack size given later is remembered too.

Enforced by: `packages/engine/test/receipts-products.test.ts`

## A photo's file is named after its content

The file's name holds part of the SHA-256 of its content, before the photo's own name. So two photos
called `image.jpg` never share a file, also in the trash.

Accept only the types in `receipts/photos.ts`. An SVG can carry a script, and photos are served from the
app's own origin.

Enforced by: `packages/engine/test/receipts-photos.test.ts`

## Legacy data stays intact

The freeze never unapplies a receipt split and deletes no schema or user data. An applied receipt split
is an ordinary balanced transaction. Keep its postings, categories, amounts, cleared and reconciled
state, and let it be edited. The ledger needs no receipt to read a transaction.

- No ledger table or ledger file names a receipt. Receipt tables point at `transactions`, `payees`
  and category `accounts` by id. A financial deletion cascades or clears those references through
  the foreign keys.
- Ledger code reaches receipts only through `packages/engine/src/receipts/compatibility.ts`. Two places
  call it: `engine/src/operations.ts` and the book export (`imports/export.ts`, for photo files).
- That code keeps references right when the ledger merges what they point at:
  - Payee merges carry receipts and aliases.
  - A category deletion with a replacement carries receipt lines and item categories.
  - Transaction merges and transfer formation carry payment claims.
- A rule that recategorizes existing transactions leaves alone those an applied receipt split
  (`receiptAppliedTransactions`). Removing that protection is a behavior change, not cleanup.
- Keep the migrations, receipt tables, undo triggers, photo storage, trash recovery and backup
  sidecars. Undo and redo reverse compatibility changes. `export_book` and `restore_book` keep
  receipt rows and photos.
- The compatibility code maintains references only. It must not grow into matching, itemization or
  automatic application.

Enforced by: `packages/engine/test/purchases-frozen.test.ts` (applied splits, recategorization,
merges with undo and redo, backup and restore)

## Frozen code still builds and its tests still run

Frozen source must typecheck, and its tests must run.

- The receipt engine tests mock the capability on and keep the historical behavior.
- The frozen tests above prove the disabled state on older populated books.
- The receipt browser suites run only with the capability on. So a skipped one is no evidence that the
  enabled product works.

## Where its history lives

- [Purchases freeze](../specs/purchases-freeze.md): the disabled behavior, the compatibility that
  stays active, and how to return.
- [Implementation reference](../specs/purchases-reference.md): the pre-freeze behavior and the
  baseline commit it describes.
- [Purchases needs](../specs/purchases-needs.md): confirmed intent and candidate jobs. Start here
  when Purchases comes back, not from the old screens.
