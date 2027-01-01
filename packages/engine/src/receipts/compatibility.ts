import { eq, sql } from "drizzle-orm";
import type { Book } from "../book.ts";
import * as r from "./schema.ts";

export { movePayments as moveTransactionReceipts } from "./matching.ts";

export { settle } from "./settle.ts";

export { receiptAppliedTransactions } from "./view.ts";

export { keepingPhotoFiles, restorePhotoFiles as restoreLegacyPhotos } from "./photos.ts";

export { movePayeeReceipts } from "./store.ts";

export const moveBudgetCategoryReceipts = (book: Book, from: readonly string[], to: string) => {
  for (const id of from.filter((each) => each !== to)) {
    book.db
      .update(r.itemCategories)
      .set({ budgetCategoryId: to })
      .where(eq(r.itemCategories.budgetCategoryId, id))
      .run();
    book.db
      .update(r.receiptLines)
      .set({ budgetCategoryId: to })
      .where(eq(r.receiptLines.budgetCategoryId, id))
      .run();
    book.db
      .update(r.receiptLines)
      .set({ appliedCategoryId: to })
      .where(eq(r.receiptLines.appliedCategoryId, id))
      .run();
    book.db
      .update(r.receipts)
      .set({ autoAppliedSplit: sql`replace(${r.receipts.autoAppliedSplit}, ${id}, ${to})` })
      .where(sql`instr(${r.receipts.autoAppliedSplit}, ${id}) > 0`)
      .run();
  }
};
