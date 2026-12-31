import type { receipts } from "@reeve/contract/catalog";
import type { DomainHandlers } from "../handler.ts";
import { deleteAlias, listAliases, upsertAlias } from "./aliases.ts";
import { applyReceipt, splitPreview } from "./apply.ts";
import {
  adjustmentReceipt,
  autoApplying,
  eachHoldsReceipt,
  holdsNoReceipt,
  holdsReceipt,
  isReceipt,
  lineReceipt,
} from "./auto.ts";
import type { Touched } from "./auto.ts";
import { assignLineProduct, suggestProducts, unassignedLines } from "./assign.ts";
import {
  createItemCategory,
  deleteItemCategory,
  listItemCategories,
  moveItemCategory,
  updateItemCategory,
} from "./categories.ts";
import {
  autoMatch,
  linkPayment,
  suggestMatches,
  transactionReceipts,
  transactionsWithReceipts,
  unlinkPayment,
} from "./matching.ts";
import { attachPhoto, deletePhoto, listPhotos, photoContent } from "./photos.ts";
import { cheapestStores, itemSpending, priceChanges, priceHistory } from "./prices.ts";
import { productActivity, productSummary } from "./product-activity.ts";
import {
  createProduct,
  deleteProduct,
  getProduct,
  listProducts,
  mergeProducts,
  updateProduct,
} from "./products.ts";
import {
  addAdjustment,
  addLines,
  createReceipt,
  deleteAdjustment,
  deleteLines,
  deleteReceipt,
  importReceipts,
  reorderLines,
  updateAdjustment,
  updateLine,
  updateReceipt,
} from "./receipts.ts";
import { receiptActivity, receiptPage } from "./receipt-activity.ts";
import { getReceipt, receiptRow } from "./view.ts";

const all = (): Touched => "all";

export const receiptHandlers = {
  create_receipt: autoApplying(
    () => [],
    createReceipt,
    holdsReceipt,
    (result) => [result.receipt.id],
  ),
  import_receipts: autoApplying(
    () => [],
    importReceipts,
    eachHoldsReceipt,
    (results) => results.map((result) => result.receipt.id),
  ),
  get_receipt: (book, input) => getReceipt(book, input.id),
  list_receipts: receiptPage,
  receipt_activity: receiptActivity,
  update_receipt: autoApplying((_, input) => [input.id], updateReceipt, isReceipt),
  delete_receipt: (book, input) => deleteReceipt(book, input.id),
  add_receipt_lines: autoApplying((_, input) => [input.receipt], addLines, isReceipt),
  update_receipt_line: autoApplying(
    (book, input) => lineReceipt(book, input.id),
    updateLine,
    isReceipt,
  ),
  delete_receipt_lines: autoApplying((_, input) => [input.receipt], deleteLines, isReceipt),
  reorder_receipt_lines: reorderLines,
  add_receipt_adjustment: autoApplying((_, input) => [input.receipt], addAdjustment, isReceipt),
  update_receipt_adjustment: autoApplying(
    (book, input) => adjustmentReceipt(book, input.id),
    updateAdjustment,
    isReceipt,
  ),
  delete_receipt_adjustment: autoApplying(
    (book, input) => adjustmentReceipt(book, input.id),
    (book, input) => deleteAdjustment(book, input.id),
    isReceipt,
  ),

  suggest_receipt_matches: (book, input) => suggestMatches(book, input.id, input.limit),
  link_receipt_payment: autoApplying((_, input) => [input.receipt], linkPayment, isReceipt),
  unlink_receipt_payment: autoApplying((_, input) => [input.receipt], unlinkPayment, isReceipt),
  auto_match_receipts: autoApplying(
    () => [],
    autoMatch,
    holdsNoReceipt,
    (result) => result.linked.map((link) => link.receiptId),
  ),
  list_transaction_receipts: (book, input) => transactionReceipts(book, input.transaction),
  transactions_with_receipts: transactionsWithReceipts,

  receipt_split_preview: splitPreview,
  apply_receipt_to_transaction: applyReceipt,

  attach_receipt_photo: (book, input) => {
    receiptRow(book, input.receipt);
    return attachPhoto(book, input);
  },
  list_receipt_photos: (book, input) => {
    receiptRow(book, input.receipt);
    return listPhotos(book, input.receipt);
  },
  get_receipt_photo: (book, input) => photoContent(book, input.id, input.content ?? false),
  delete_receipt_photo: (book, input) => deletePhoto(book, input.id),

  list_item_categories: listItemCategories,
  create_item_category: createItemCategory,
  update_item_category: autoApplying(all, updateItemCategory, holdsNoReceipt),
  move_item_category: autoApplying(all, moveItemCategory, holdsNoReceipt),
  delete_item_category: autoApplying(
    all,
    (book, input) => deleteItemCategory(book, input.id),
    holdsNoReceipt,
  ),

  list_products: listProducts,
  get_product: (book, input) => getProduct(book, input.id),
  create_product: createProduct,
  update_product: autoApplying(all, updateProduct, holdsNoReceipt),
  delete_product: autoApplying(all, (book, input) => deleteProduct(book, input.id), holdsNoReceipt),
  merge_products: autoApplying(all, mergeProducts, holdsNoReceipt),
  list_aliases: listAliases,
  create_alias: (book, input) => upsertAlias(book, { ...input, rejected: false }),
  delete_alias: (book, input) => deleteAlias(book, input.id),
  reject_alias: (book, input) => upsertAlias(book, { ...input, rejected: true }),
  assign_line_product: autoApplying(
    (book, input) => (input.applyToSimilar === true ? "all" : lineReceipt(book, input.line)),
    assignLineProduct,
    holdsReceipt,
  ),
  suggest_products: (book, input) => suggestProducts(book.db, input),
  list_unassigned_lines: unassignedLines,

  product_price_history: priceHistory,
  price_changes: priceChanges,
  cheapest_stores: (book, input) => cheapestStores(book, input.id),
  item_spending: itemSpending,
  product_activity: productActivity,
  product_summary: (book, input) => productSummary(book, input.id),
} satisfies DomainHandlers<typeof receipts>;
