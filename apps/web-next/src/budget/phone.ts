import type { Book, BudgetCategoryMonth } from "@reeve/contract";
import { money } from "#books/format";

export interface CategoryLineFacts {
  readonly name: string;
  readonly income: boolean;
  readonly cell: Pick<BudgetCategoryMonth, "balance" | "budgeted" | "spent">;
}

export const categoryLine = (book: Book, { cell, income, name }: CategoryLineFacts): string =>
  income
    ? `${name}: received ${money(book, cell.spent)}`
    : `${name}: budgeted ${money(book, cell.budgeted)}, spent ${money(book, cell.spent)}, balance ${money(book, cell.balance)}`;
