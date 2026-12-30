import { Predicate } from "effect";
import { readSettings } from "../book.ts";
import type { Book } from "../book.ts";

export const firstDayOfWeek = (book: Book): number => readSettings(book.db).firstDayOfWeek;

export interface CategoryRow {
  readonly id: string;
  readonly name: string;
  readonly hidden: number;
  readonly group_id: string;
  readonly group_name: string;
  readonly group_hidden: number;
  readonly is_income: number;
  readonly parent_id: string | null;
}

const inTreeOrder = (rows: readonly CategoryRow[]): CategoryRow[] => {
  const ids = new Set(rows.map((row) => row.id));

  const children = Map.groupBy(rows, (row) =>
    row.parent_id !== null && ids.has(row.parent_id) ? row.parent_id : null,
  );

  const visit = (parent: string | null): CategoryRow[] =>
    (children.get(parent) ?? []).flatMap((row) => [row, ...visit(row.id)]);

  return visit(null);
};

export const categoryRows = (book: Book): CategoryRow[] =>
  inTreeOrder(
    book.client
      .prepare(
        `SELECT c.id, c.name, c.hidden, g.id AS group_id, g.name AS group_name, g.hidden AS group_hidden,
           g.is_income, c.parent_id
         FROM accounts c JOIN category_groups g ON g.id = c.group_id
         WHERE c.type IN ('expense', 'income') AND c.system IS NULL
         ORDER BY g.is_income, g.sort_order, g.name, c.sort_order, c.name`,
      )
      .all() as unknown as CategoryRow[],
  );

export const groupRows = (book: Book) =>
  book.client
    .prepare(
      "SELECT id, name, hidden, is_income FROM category_groups ORDER BY is_income, sort_order, name",
    )
    .all() as unknown as { id: string; name: string; hidden: number; is_income: number }[];

interface CategoryCondition {
  readonly field: string;
  readonly op: string;
  readonly value?: unknown;
}

const isCategoryCondition = (condition: CategoryCondition) =>
  condition.field === "category" || condition.field === "category_group";

export const isSupportedCategoryCondition = (condition: CategoryCondition): boolean => {
  if (!isCategoryCondition(condition)) {
    return false;
  }

  if (["is", "isNot", "contains", "doesNotContain", "matches"].includes(condition.op)) {
    return Predicate.isString(condition.value);
  }

  if (condition.op === "oneOf" || condition.op === "notOneOf") {
    return Array.isArray(condition.value) && condition.value.every((id) => Predicate.isString(id));
  }

  return false;
};

export const filterCategoriesByConditions = <C extends CategoryRow>(
  categories: readonly C[],
  conditions: readonly CategoryCondition[] | undefined,
  op: "and" | "or" | undefined,
): C[] => {
  const relevant = (conditions ?? []).filter(isCategoryCondition);

  if (relevant.length === 0 || !relevant.every(isSupportedCategoryCondition)) {
    return [...categories];
  }

  const matches = (category: C, condition: CategoryCondition) => {
    const key = condition.field === "category_group" ? category.group_id : category.id;
    const text = condition.field === "category_group" ? category.group_name : category.name;
    const { value } = condition;

    switch (condition.op) {
      case "is": {
        return key === value;
      }

      case "isNot": {
        return key !== value;
      }

      case "oneOf": {
        return (value as string[]).includes(key);
      }

      case "notOneOf": {
        return !(value as string[]).includes(key);
      }

      case "contains": {
        return text.toLowerCase().includes(String(value).toLowerCase());
      }

      case "doesNotContain": {
        return !text.toLowerCase().includes(String(value).toLowerCase());
      }

      case "matches": {
        try {
          // oxlint-disable-next-line eslint/require-unicode-regexp -- A person's own pattern keeps the non-Unicode syntax Actual accepts; the u flag would reject some.
          return String(value).length <= 256 && new RegExp(String(value), "i").test(text);
        } catch {
          return false;
        }
      }

      default: {
        return true;
      }
    }
  };

  return categories.filter((category) =>
    op === "or"
      ? relevant.some((condition) => matches(category, condition))
      : relevant.every((condition) => matches(category, condition)),
  );
};

export const budgetedRows = (book: Book, from: number, to: number) =>
  book.client
    .prepare(
      `SELECT month, category_id, amount FROM budgets
       WHERE budget_type = ? AND month >= ? AND month <= ? AND amount != 0`,
    )
    .all(readSettings(book.db).budgetType, from, to) as unknown as {
    month: number;
    category_id: string;
    amount: number;
  }[];
