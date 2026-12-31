import { sql } from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import type { SQLiteColumn, SQLiteTable } from "drizzle-orm/sqlite-core";
import type { Db } from "../db/open.ts";

export const nextPlace = (db: Db, table: SQLiteTable, place: SQLiteColumn, where?: SQL): number =>
  (db
    .select({ max: sql<number | null>`max(${place})` })
    .from(table)
    .where(where)
    .get()?.max ?? 0) + 1;

export const reorder = (ids: readonly string[], id: string, before: string | null | undefined) => {
  const rest = ids.filter((each) => each !== id);
  const at = before === null || before === undefined ? -1 : rest.indexOf(before);
  return at === -1 ? [...rest, id] : rest.toSpliced(at, 0, id);
};

export const treeOrder = <Row extends { readonly id: string; readonly parentId: string | null }>(
  rows: readonly Row[],
): Row[] => {
  const ids = new Set(rows.map((row) => row.id));
  const children = Map.groupBy(rows, (row) =>
    row.parentId !== null && ids.has(row.parentId) ? row.parentId : null,
  );
  const visit = (parent: string | null): Row[] =>
    (children.get(parent) ?? []).flatMap((row) => [row, ...visit(row.id)]);
  return visit(null);
};
