import { and, desc, eq, lt } from "drizzle-orm";
import type { Db } from "../db/open.ts";
import * as t from "../db/schema.ts";

type BudgetCell = Pick<typeof t.budgets.$inferSelect, "budgetType" | "month" | "categoryId">;

export const inheritedCarryover = (db: Db, { budgetType, month, categoryId }: BudgetCell) =>
  db
    .select({ carryover: t.budgets.carryover })
    .from(t.budgets)
    .where(
      and(
        eq(t.budgets.budgetType, budgetType),
        eq(t.budgets.categoryId, categoryId),
        lt(t.budgets.month, month),
      ),
    )
    .orderBy(desc(t.budgets.month))
    .get()?.carryover ?? false;
