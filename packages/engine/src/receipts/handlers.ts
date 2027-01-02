import type { purchases } from "@reeve/contract/catalog";
import type { Book } from "../book.ts";
import type { DomainHandlers } from "../handler.ts";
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
  transactionsWithReceipts,
  unlinkPayment,
} from "./matching.ts";
import { attachPhoto, deletePhoto, photoContent } from "./photos.ts";
import { itemSpending } from "./prices.ts";
import { productActivity } from "./product-activity.ts";
import {
  createProduct,
  deleteProducts,
  getProduct,
  listProducts,
  mergeProducts,
  updateProduct,
  updateProducts,
} from "./products.ts";
import { addedReceipt, createReceipt, deleteReceipt, lineRow, updateReceipt } from "./receipts.ts";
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
  get_receipt: (book, input) => getReceipt(book, input.id),
  list_receipts: receiptPage,
  receipt_activity: receiptActivity,
  update_receipt: (book, input) =>
    changing(book, input.id, () => {
      const { isHeaderGiven } = updateReceipt(book, input);
      if (isHeaderGiven) {
        settle(book, { receipts: [input.id] });
      }
    }),
  delete_receipt: (book, input) => deleteReceipt(book, input.id),

  suggest_receipt_matches: (book, input) => suggestMatches(book, input.id, input.limit),
  link_receipt_payment: (book, input) =>
    changing(book, input.receipt, () => {
      linkPayment(book, input, "person");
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
  transactions_with_receipts: transactionsWithReceipts,

  receipt_split_preview: splitPreview,
  apply_receipt_to_transaction: applyReceipt,

  attach_receipt_photo: (book, input, books) => attachPhoto(books, book, input, receiptRow),
  get_receipt_photo: (book, input) => photoContent(book, input.id, input.content ?? false),
  delete_receipt_photo: (book, input) => deletePhoto(book, input.id),

  list_item_categories: listItemCategories,
  create_item_category: createItemCategory,
  update_item_category: recategorizing(updateItemCategory),
  move_item_category: recategorizing(moveItemCategory),
  delete_item_category: (book, input) =>
    settling(book, "all", () => deleteItemCategory(book, input.id)),

  list_products: listProducts,
  get_product: getProduct,
  create_product: createProduct,
  update_product: recategorizing(updateProduct),
  update_products: recategorizing(updateProducts),
  delete_products: (book, input) => settling(book, "all", () => deleteProducts(book, input.ids)),
  merge_products: recategorizing(mergeProducts),
  assign_line_product: (book, input) => {
    const { receiptId } = lineRow(book.db, input.line);
    const assigned = settling(book, input.applyToSimilar === true ? "all" : [receiptId], () =>
      assignLineProduct(book, input),
    );
    return { receipt: getReceipt(book, receiptId), ...assigned };
  },
  suggest_products: (book, input) => suggestProducts(book.db, input),
  list_unassigned_lines: unassignedLines,

  item_spending: itemSpending,
  product_activity: productActivity,
} satisfies DomainHandlers<typeof purchases>;
