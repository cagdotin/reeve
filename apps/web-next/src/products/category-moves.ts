import type { ItemCategory } from "@reeve/contract/catalog";

export interface CategoryMove {
  readonly parentId: string | null;
  readonly before: string | null;
}

export interface CategoryMoves {
  readonly parent: ItemCategory | undefined;
  readonly above: ItemCategory | undefined;
  readonly up: CategoryMove | null;
  readonly down: CategoryMove | null;
  readonly into: CategoryMove | null;
  readonly out: CategoryMove | null;
}

const siblingsOf = (categories: readonly ItemCategory[], { parentId }: ItemCategory) =>
  categories.filter((each) => each.parentId === parentId);

const after = (categories: readonly ItemCategory[], category: ItemCategory, steps: number) => {
  const siblings = siblingsOf(categories, category);
  const index = siblings.findIndex(({ id }) => id === category.id);

  return siblings[index + steps];
};

export const categoryMoves = (
  categories: readonly ItemCategory[],
  category: ItemCategory,
): CategoryMoves => {
  const { parentId } = category;
  const parent = categories.find(({ id }) => id === parentId);
  const siblings = siblingsOf(categories, category);
  const above = siblings[siblings.findIndex(({ id }) => id === category.id) - 1];

  return {
    parent,
    above,
    up: above === undefined ? null : { parentId, before: above.id },
    down:
      after(categories, category, 1) === undefined
        ? null
        : { parentId, before: after(categories, category, 2)?.id ?? null },
    into: above === undefined ? null : { parentId: above.id, before: null },
    out:
      parent === undefined
        ? null
        : { parentId: parent.parentId, before: after(categories, parent, 1)?.id ?? null },
  };
};
