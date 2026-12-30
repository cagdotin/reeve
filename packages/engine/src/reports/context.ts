import { Predicate, Schema } from "effect";
import { readSettings } from "../book.ts";
import type { Book } from "../book.ts";
import { rowReader } from "../db/rows.ts";

export const firstDayOfWeek = (book: Book): number => readSettings(book.db).firstDayOfWeek;

const CategoryRowSchema = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  hidden: Schema.Finite,
  group_id: Schema.String,
  group_name: Schema.String,
  group_hidden: Schema.Finite,
  is_income: Schema.Finite,
  parent_id: Schema.NullOr(Schema.String),
});

export type CategoryRow = typeof CategoryRowSchema.Type;

const CategoryRows = rowReader(CategoryRowSchema);

const GroupRows = rowReader(
  Schema.Struct({
    id: Schema.String,
    name: Schema.String,
    hidden: Schema.Finite,
    is_income: Schema.Finite,
  }),
);

const BudgetedRows = rowReader(
  Schema.Struct({
    month: Schema.Finite,
    category_id: Schema.String,
    amount: Schema.Finite,
  }),
);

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
    CategoryRows.all(
      book.client.prepare(
        `SELECT c.id, c.name, c.hidden, g.id AS group_id, g.name AS group_name, g.hidden AS group_hidden,
           g.is_income, c.parent_id
         FROM accounts c JOIN category_groups g ON g.id = c.group_id
         WHERE c.type IN ('expense', 'income') AND c.system IS NULL
         ORDER BY g.is_income, g.sort_order, g.name, c.sort_order, c.name`,
      ),
    ),
  );

export const groupRows = (book: Book) =>
  GroupRows.all(
    book.client.prepare(
      "SELECT id, name, hidden, is_income FROM category_groups ORDER BY is_income, sort_order, name",
    ),
  );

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
        return Array.isArray(value) && value.includes(key);
      }

      case "notOneOf": {
        return !(Array.isArray(value) && value.includes(key));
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
  BudgetedRows.all(
    book.client.prepare(
      `SELECT month, category_id, amount FROM budgets
       WHERE budget_type = ? AND month >= ? AND month <= ? AND amount != 0`,
    ),
    readSettings(book.db).budgetType,
    from,
    to,
  );
