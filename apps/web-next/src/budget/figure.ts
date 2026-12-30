import type { Category, CategoryGroup } from "@reeve/contract";
import { categorySubtree } from "@reeve/contract/rules";
import { monthName } from "@reeve/contract/targets";
import { Schema } from "effect";

export const BudgetFigureSchema = Schema.Struct({
  kind: Schema.Literals(["category", "group"]),
  id: Schema.String,
  name: Schema.String,
  month: Schema.String,
  income: Schema.Boolean,
  categories: Schema.Array(Schema.String),
});

export type BudgetFigure = typeof BudgetFigureSchema.Type;

export const categoryFigure = (
  group: CategoryGroup,
  category: Category,
  month: string,
): BudgetFigure => ({
  kind: "category",
  id: category.id,
  name: category.name,
  month,
  income: group.isIncome,
  categories: [...categorySubtree(group.categories, category.id)],
});

export const groupFigure = (group: CategoryGroup, month: string): BudgetFigure => ({
  kind: "group",
  id: group.id,
  name: group.name,
  month,
  income: group.isIncome,
  categories: group.categories.map(({ id }) => id),
});

export const figureTitle = ({ month, name }: Pick<BudgetFigure, "month" | "name">): string =>
  `${name} · ${monthName(month)}`;

const scopeWords = ({ categories, kind, name }: BudgetFigure): string => {
  if (kind === "group") {
    return `the ${name} group`;
  }

  return categories.length > 1 ? `${name} and its subcategories` : name;
};

export const figureLead = (figure: BudgetFigure): string =>
  `${figure.income ? "Received in" : "Spent from"} ${scopeWords(figure)} in ${monthName(figure.month)}: `;

export const figureNote = ({ kind, name }: BudgetFigure): string =>
  `. A split counts only its lines in ${kind === "group" ? "the group" : name}, and a transfer off the budget counts when it names the category.`;
