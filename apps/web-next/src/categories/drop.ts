import type { CategoryGroup } from "@reeve/contract";
import { categoryLevels, categorySubtree } from "@reeve/contract/rules";
import { Option, Schema } from "effect";

export const DraggedSchema = Schema.Struct({
  kind: Schema.Literals(["group", "category"]),
  id: Schema.String,
});

export type Dragged = typeof DraggedSchema.Type;

export type Target =
  | { readonly kind: "group"; readonly id: string }
  | {
      readonly kind: "category";
      readonly id: string;
      readonly groupId: string;
      readonly expanded: boolean;
    };

const DropMarkSchema = Schema.Struct({
  row: Schema.String,
  edge: Schema.Literals(["before", "after", "inside"]),
  level: Schema.Finite,
});

export type DropMark = typeof DropMarkSchema.Type;

export const DropSchema = Schema.Union([
  Schema.Struct({
    kind: Schema.Literal("group"),
    id: Schema.String,
    before: Schema.NullOr(Schema.String),
    mark: DropMarkSchema,
  }),
  Schema.Struct({
    kind: Schema.Literal("category"),
    id: Schema.String,
    groupId: Schema.String,
    parent: Schema.NullOr(Schema.String),
    before: Schema.NullOr(Schema.String),
    mark: DropMarkSchema,
  }),
]);

export type Drop = typeof DropSchema.Type;

const decodeDragged = Schema.decodeUnknownOption(DraggedSchema);

export const rowNamed = (name: string): Dragged | null => {
  const colon = name.indexOf(":");

  return Option.getOrNull(decodeDragged({ kind: name.slice(0, colon), id: name.slice(colon + 1) }));
};

export const nameOf = (groups: readonly CategoryGroup[], { id, kind }: Dragged): string => {
  const rows = kind === "group" ? groups : groups.flatMap(({ categories }) => categories);

  return rows.find((row) => row.id === id)?.name ?? "";
};

export const draggedRows = (
  groups: readonly CategoryGroup[],
  dragged: Dragged | null,
): ReadonlySet<string> => {
  if (dragged === null) {
    return new Set();
  }

  const home = groups.find(({ categories }) => categories.some(({ id }) => id === dragged.id));

  return dragged.kind === "group" || home === undefined
    ? new Set([dragged.id])
    : categorySubtree(home.categories, dragged.id);
};

const nextOf = (ids: readonly string[], id: string) => ids[ids.indexOf(id) + 1] ?? null;

const groupDrop = (
  groups: readonly CategoryGroup[],
  id: string,
  target: Target,
  fraction: number,
): Drop | null => {
  const moving = groups.find((group) => group.id === id);
  const overId = target.kind === "group" ? target.id : target.groupId;
  const over = groups.find((group) => group.id === overId);

  if (!moving || !over || over.id === id || over.isIncome !== moving.isIncome) {
    return null;
  }

  const siblings = groups.flatMap((group) =>
    group.isIncome === moving.isIncome ? [group.id] : [],
  );

  const rest = siblings.filter((each) => each !== id);
  const edge = target.kind === "group" && fraction < 0.5 ? "before" : "after";
  const before = edge === "before" ? over.id : nextOf(rest, over.id);

  if (before === nextOf(siblings, id)) {
    return null;
  }

  return { kind: "group", id, before, mark: { row: `section:${over.id}`, edge, level: 0 } };
};

const categoryDrop = (
  groups: readonly CategoryGroup[],
  id: string,
  target: Target,
  fraction: number,
  maxDepth: number,
): Drop | null => {
  const home = groups.find((group) => group.categories.some((each) => each.id === id));
  const moving = home?.categories.find((each) => each.id === id);
  const groupId = target.kind === "group" ? target.id : target.groupId;
  const group = groups.find((each) => each.id === groupId);

  if (!home || !moving || !group || group.isIncome !== home.isIncome) {
    return null;
  }

  const homeLevels = categoryLevels(home.categories);
  const subtree = categorySubtree(home.categories, id);
  const base = homeLevels.get(id) ?? 0;
  const height = 1 + Math.max(0, ...[...subtree].map((each) => (homeLevels.get(each) ?? 0) - base));

  const children = (parent: string | null) =>
    group.categories.filter((each) => each.parentId === parent && each.id !== id).map((c) => c.id);

  const place = (
    parent: string | null,
    before: string | null,
    edge: DropMark["edge"],
    level: number,
  ): Drop | null => {
    if (level + height > maxDepth) {
      return null;
    }

    if (group.id === home.id && parent === moving.parentId) {
      const siblings = home.categories.filter((each) => each.parentId === parent).map((c) => c.id);

      if (before === nextOf(siblings, id)) {
        return null;
      }
    }

    const row = target.kind === "group" ? `group:${group.id}` : `category:${target.id}`;

    return { kind: "category", id, groupId: group.id, parent, before, mark: { row, edge, level } };
  };

  if (target.kind === "group") {
    return place(null, children(null)[0] ?? null, "inside", 0);
  }

  const over = group.categories.find((each) => each.id === target.id);

  if (!over || subtree.has(over.id)) {
    return null;
  }

  const level = categoryLevels(group.categories).get(over.id) ?? 0;

  if (fraction < 1 / 3) {
    return place(over.parentId, over.id, "before", level);
  }

  if (fraction < 2 / 3) {
    return place(over.id, null, "inside", level + 1);
  }

  if (target.expanded) {
    return place(over.id, children(over.id)[0] ?? null, "after", level + 1);
  }

  return place(over.parentId, nextOf(children(over.parentId), over.id), "after", level);
};

export const resolveDrop = (
  groups: readonly CategoryGroup[],
  dragged: Dragged,
  target: Target,
  fraction: number,
  maxDepth: number,
): Drop | null =>
  dragged.kind === "group"
    ? groupDrop(groups, dragged.id, target, fraction)
    : categoryDrop(groups, dragged.id, target, fraction, maxDepth);
