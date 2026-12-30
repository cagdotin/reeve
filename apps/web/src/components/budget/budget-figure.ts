import type { Category, CategoryGroup } from "@reeve/contract";
import type { FigureScope } from "@/components/figure-records";

export interface BudgetFigure extends FigureScope {
  readonly of: { readonly kind: "category" | "group"; readonly id: string };
  readonly income: boolean;
}

const subtree = (group: CategoryGroup, id: string) => {
  const ids = [id];

  for (let at = 0; at < ids.length; at += 1) {
    for (const each of group.categories) {
      if (each.parentId === ids[at]) {
        ids.push(each.id);
      }
    }
  }

  return ids;
};

export const categoryFigure = (
  group: CategoryGroup,
  category: Category,
  month: string,
  income: boolean,
): BudgetFigure => ({
  name: category.name,
  month,
  income,
  of: { kind: "category", id: category.id },
  categories: subtree(group, category.id),
});

export const groupFigure = (
  group: CategoryGroup,
  month: string,
  income: boolean,
): BudgetFigure => ({
  name: group.name,
  month,
  income,
  of: { kind: "group", id: group.id },
  categories: group.categories.map((each) => each.id),
});
