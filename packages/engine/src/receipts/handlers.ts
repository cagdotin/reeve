import type { receipts } from "@reeve/contract/catalog";
import type { Book } from "../book.ts";
import type { DomainHandlers } from "../handler.ts";
import { deleteAlias, listAliases, upsertAlias } from "./aliases.ts";
import { applyReceipt, splitPreview } from "./apply.ts";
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
  addedReceipt,
  addLines,
  adjustmentRow,
  createReceipt,
  deleteAdjustment,
  deleteLines,
  deleteReceipt,
  importReceipts,
  lineRow,
  reorderLines,
  updateAdjustment,
  updateLine,
  updateReceipt,
} from "./receipts.ts";
import { receiptActivity, receiptPage } from "./receipt-activity.ts";
import { settle, settling } from "./settle.ts";
import type { Receipt } from "./types.ts";
import { getReceipt, receiptRow } from "./view.ts";

const changing = (book: Book, receipt: string, write: () => void): Receipt => {
  settling(book, [receipt], write);
  return getReceipt(book, receipt);
};

const recategorizing =
  <I, A>(write: (book: Book, input: I) => A) =>
  (book: Book, input: I): A =>
    settling(book, "all", () => write(book, input));

export const receiptHandlers = {
  create_receipt: (book, input) => {
    const added = createReceipt(book, input);
    const created = added.created ? [added.id] : [];
    settle(book, { receipts: created, paid: created });
    return addedReceipt(book, added);
  },
  import_receipts: (book, input) => {
    const added = importReceipts(book, input);
    const created = added.flatMap((each) => (each.created ? [each.id] : []));
    settle(book, { receipts: created, paid: created });
    return added.map((each) => addedReceipt(book, each));
  },
  get_receipt: (book, input) => getReceipt(book, input.id),
  list_receipts: receiptPage,
  receipt_activity: receiptActivity,
  update_receipt: (book, input) =>
    changing(book, input.id, () => {
      updateReceipt(book, input);
      settle(book, { receipts: [input.id] });
    }),
  delete_receipt: (book, input) => deleteReceipt(book, input.id),
  add_receipt_lines: (book, input) =>
    changing(book, input.receipt, () => {
      addLines(book, input);
    }),
  update_receipt_line: (book, input) =>
    changing(book, lineRow(book.db, input.id).receiptId, () => {
      updateLine(book, input);
    }),
  delete_receipt_lines: (book, input) =>
    changing(book, input.receipt, () => {
      deleteLines(book, input);
    }),
  reorder_receipt_lines: reorderLines,
  add_receipt_adjustment: (book, input) =>
    changing(book, input.receipt, () => {
      addAdjustment(book, input);
    }),
  update_receipt_adjustment: (book, input) =>
    changing(book, adjustmentRow(book.db, input.id).receiptId, () => {
      updateAdjustment(book, input);
    }),
  delete_receipt_adjustment: (book, input) =>
    changing(book, adjustmentRow(book.db, input.id).receiptId, () => {
      deleteAdjustment(book, input.id);
    }),

  suggest_receipt_matches: (book, input) => suggestMatches(book, input.id, input.limit),
  link_receipt_payment: (book, input) =>
    changing(book, input.receipt, () => {
      linkPayment(book, input);
    }),
  unlink_receipt_payment: (book, input) =>
    changing(book, input.receipt, () => {
      unlinkPayment(book, input);
    }),
  auto_match_receipts: (book, input) => {
    const matches = autoMatch(book, input);
    settle(book, { paid: matches.linked.map((link) => link.receiptId) });
    return matches;
  },
  list_transaction_receipts: (book, input) => transactionReceipts(book, input.transaction),
  transactions_with_receipts: transactionsWithReceipts,

  receipt_split_preview: splitPreview,
  apply_receipt_to_transaction: applyReceipt,

  attach_receipt_photo: (book, input, books) => attachPhoto(books, book, input, receiptRow),
  list_receipt_photos: (book, input) => {
    receiptRow(book, input.receipt);
    return listPhotos(book, input.receipt);
  },
  get_receipt_photo: (book, input) => photoContent(book, input.id, input.content ?? false),
  delete_receipt_photo: (book, input) => deletePhoto(book, input.id),

  list_item_categories: listItemCategories,
  create_item_category: createItemCategory,
  update_item_category: recategorizing(updateItemCategory),
  move_item_category: recategorizing(moveItemCategory),
  delete_item_category: (book, input) =>
    settling(book, "all", () => deleteItemCategory(book, input.id)),

  list_products: listProducts,
  get_product: (book, input) => getProduct(book, input.id),
  create_product: createProduct,
  update_product: recategorizing(updateProduct),
  delete_product: (book, input) => settling(book, "all", () => deleteProduct(book, input.id)),
  merge_products: recategorizing(mergeProducts),
  list_aliases: listAliases,
  create_alias: (book, input) => upsertAlias(book, { ...input, rejected: false }),
  delete_alias: (book, input) => deleteAlias(book, input.id),
  reject_alias: (book, input) => upsertAlias(book, { ...input, rejected: true }),
  assign_line_product: (book, input) => {
    const { receiptId } = lineRow(book.db, input.line);
    const assigned = settling(book, input.applyToSimilar === true ? "all" : [receiptId], () =>
      assignLineProduct(book, input),
    );
    return { receipt: getReceipt(book, receiptId), ...assigned };
  },
  suggest_products: (book, input) => suggestProducts(book.db, input),
  list_unassigned_lines: unassignedLines,

  product_price_history: priceHistory,
  price_changes: priceChanges,
  cheapest_stores: (book, input) => cheapestStores(book, input.id),
  item_spending: itemSpending,
  product_activity: productActivity,
  product_summary: (book, input) => productSummary(book, input.id),
} satisfies DomainHandlers<typeof receipts>;
