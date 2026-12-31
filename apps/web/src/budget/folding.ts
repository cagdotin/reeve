import type { CategoryGroup } from "@reeve/contract";
import { Option, Schema } from "effect";

export const FoldingSchema = Schema.Struct({
  groups: Schema.Array(Schema.String),
  rows: Schema.Array(Schema.String),
});

export type Folding = typeof FoldingSchema.Type;

export const UNFOLDED: Folding = { groups: [], rows: [] };

const decodeList = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.Array(Schema.Unknown)));

const isId = Schema.is(Schema.String);

export const readFolded = (saved: string | null): readonly string[] =>
  Option.match(decodeList(saved ?? "[]"), {
    onNone: () => [],
    onSome: (values) => values.filter(isId),
  });

export const writeFolded = (ids: readonly string[]): string => JSON.stringify(ids);

export const toggledId = (ids: readonly string[], id: string): readonly string[] =>
  ids.includes(id) ? ids.filter((each) => each !== id) : [...ids, id];

const parentsIn = (groups: readonly CategoryGroup[]): readonly string[] => [
  ...new Set(
    groups.flatMap(({ categories }) => categories.flatMap(({ parentId }) => parentId ?? [])),
  ),
];

export const everythingFolded = (groups: readonly CategoryGroup[]): Folding => ({
  groups: groups.map(({ id }) => id),
  rows: parentsIn(groups),
});

export const isAnyFolded = (folding: Folding, groups: readonly CategoryGroup[]): boolean =>
  groups.some(({ id }) => folding.groups.includes(id)) ||
  parentsIn(groups).some((id) => folding.rows.includes(id));
