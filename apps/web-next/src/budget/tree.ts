import type { Category, CategoryGroup } from "@reeve/contract";
import { categoryLevels, hiddenCategories } from "@reeve/contract/rules";

export interface TreeRow {
  readonly category: Category;
  readonly level: number;
  readonly hasChildren: boolean;
  readonly collapsed: boolean;
}

export const treeRows = (
  group: CategoryGroup,
  showHidden: boolean,
  collapsed: readonly string[],
): readonly TreeRow[] => {
  const hidden = hiddenCategories(group.categories);
  const visible = group.categories.filter(({ id }) => showHidden || !hidden.has(id));
  const levels = categoryLevels(group.categories);
  const parents = new Set(visible.map(({ parentId }) => parentId));
  const skipped = new Set<string>();

  return visible.flatMap((category) => {
    const { id, parentId } = category;

    if (parentId !== null && (skipped.has(parentId) || collapsed.includes(parentId))) {
      skipped.add(id);

      return [];
    }

    return [
      {
        category,
        level: levels.get(id) ?? 0,
        hasChildren: parents.has(id),
        collapsed: collapsed.includes(id),
      },
    ];
  });
};

export const isParent = (groups: readonly CategoryGroup[], id: string): boolean =>
  groups.some(({ categories }) => categories.some(({ parentId }) => parentId === id));

export const shownGroups = (groups: readonly CategoryGroup[], showHidden: boolean) =>
  groups.filter(({ hidden }) => showHidden || !hidden);
