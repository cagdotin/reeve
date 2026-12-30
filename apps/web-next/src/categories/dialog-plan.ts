import type { CategoryGroup } from "@reeve/contract";
import type { CategoryChoiceOptions } from "./options.ts";
import { CategoryRequestSchema } from "./request.ts";
import type { CategoryRequest } from "./request.ts";

export interface CategoryDraft {
  readonly name: string;
  readonly description: string;
  readonly groupId: string | null;
  readonly transfer: string | null;
}

const blank = (groups: readonly CategoryGroup[]): CategoryDraft => ({
  name: "",
  description: "",
  groupId: groups.find(({ isIncome }) => !isIncome)?.id ?? groups[0]?.id ?? null,
  transfer: null,
});

const described = (
  { description, name }: { readonly name: string; readonly description: string | null },
  groups: readonly CategoryGroup[],
): CategoryDraft => ({ ...blank(groups), name, description: description ?? "" });

export const draftFor = (
  request: CategoryRequest,
  groups: readonly CategoryGroup[],
): CategoryDraft =>
  CategoryRequestSchema.match(request, {
    CreatingGroup: () => blank(groups),
    CreatingCategory: () => blank(groups),
    EditingGroup: ({ group }) => described(group, groups),
    EditingCategory: ({ category }) => described(category, groups),
    DeletingGroup: () => blank(groups),
    DeletingCategory: () => blank(groups),
  });

export interface DialogWords {
  readonly title: string;
  readonly description?: string;
  readonly submit: string;
}

const TRANSFER =
  "Its transactions and budgets move to the category you pick; one with transactions cannot be deleted without it.";

export const wordsFor = (request: CategoryRequest): DialogWords =>
  CategoryRequestSchema.match(request, {
    CreatingGroup: () => ({ title: "New category group", submit: "Create" }),
    CreatingCategory: ({ group, parent }) => {
      if (parent !== null) {
        return { title: `New subcategory of ${parent.name}`, submit: "Create" };
      }

      return {
        title: group === null ? "New category" : `New category in ${group.name}`,
        submit: "Create",
      };
    },
    EditingGroup: ({ group }) => ({ title: `Edit ${group.name}`, submit: "Save" }),
    EditingCategory: ({ category }) => ({ title: `Edit ${category.name}`, submit: "Save" }),
    DeletingGroup: ({ group }) => ({
      title: `Delete ${group.name}`,
      description: TRANSFER,
      submit: "Delete",
    }),
    DeletingCategory: ({ category }) => ({
      title: `Delete ${category.name}`,
      description: `${TRANSFER} Its subcategories move up a level.`,
      submit: "Delete",
    }),
  });

export const choosesGroup = (request: CategoryRequest): boolean =>
  CategoryRequestSchema.match(request, {
    CreatingGroup: () => false,
    CreatingCategory: ({ group, parent }) => group === null && parent === null,
    EditingGroup: () => false,
    EditingCategory: () => false,
    DeletingGroup: () => false,
    DeletingCategory: () => false,
  });

export const transferTargets = (
  request: CategoryRequest,
  groups: readonly CategoryGroup[],
): CategoryChoiceOptions => {
  const spending = groups.filter(({ isIncome }) => !isIncome);

  return CategoryRequestSchema.match(request, {
    CreatingGroup: () => ({ groups: spending }),
    CreatingCategory: () => ({ groups: spending }),
    EditingGroup: () => ({ groups: spending }),
    EditingCategory: () => ({ groups: spending }),
    DeletingGroup: ({ group }) => ({ groups: spending.filter(({ id }) => id !== group.id) }),
    DeletingCategory: ({ category, group }) => ({
      groups: groups.filter(({ isIncome }) => isIncome === group.isIncome),
      income: group.isIncome,
      exclude: category.id,
    }),
  });
};

interface Change<Kind extends string> {
  readonly kind: Kind;
  readonly id: string;
  readonly name: string;
  readonly description: string;
}

interface Removal<Kind extends string> {
  readonly kind: Kind;
  readonly id: string;
  readonly payload: { readonly transferCategory?: string };
}

export type CategoryPlan =
  | { readonly kind: "incomplete" }
  | { readonly kind: "create-group"; readonly name: string; readonly description: string }
  | {
      readonly kind: "create-category";
      readonly name: string;
      readonly description: string;
      readonly place: { readonly groupId: string } | { readonly parent: string };
    }
  | Change<"update-group">
  | Change<"update-category">
  | Removal<"delete-group">
  | Removal<"delete-category">;

const INCOMPLETE: CategoryPlan = { kind: "incomplete" };

const handingOver = (transfer: string | null) =>
  transfer === null ? {} : { transferCategory: transfer };

export const planCategory = (request: CategoryRequest, draft: CategoryDraft): CategoryPlan => {
  const { description, groupId, transfer } = draft;
  const name = draft.name.trim();
  const unnamed = name === "";

  return CategoryRequestSchema.match(request, {
    CreatingGroup: (): CategoryPlan =>
      unnamed ? INCOMPLETE : { kind: "create-group", name, description },
    CreatingCategory: ({ group, parent }): CategoryPlan => {
      const home = group?.id ?? groupId;

      if (unnamed || (parent === null && home === null)) {
        return INCOMPLETE;
      }

      if (parent !== null) {
        return { kind: "create-category", name, description, place: { parent: parent.id } };
      }

      return home === null
        ? INCOMPLETE
        : { kind: "create-category", name, description, place: { groupId: home } };
    },
    EditingGroup: ({ group }): CategoryPlan =>
      unnamed ? INCOMPLETE : { kind: "update-group", id: group.id, name, description },
    EditingCategory: ({ category }): CategoryPlan =>
      unnamed ? INCOMPLETE : { kind: "update-category", id: category.id, name, description },
    DeletingGroup: ({ group }): CategoryPlan => ({
      kind: "delete-group",
      id: group.id,
      payload: handingOver(transfer),
    }),
    DeletingCategory: ({ category }): CategoryPlan => ({
      kind: "delete-category",
      id: category.id,
      payload: handingOver(transfer),
    }),
  });
};
