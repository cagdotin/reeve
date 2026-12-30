import type { RegisterRow } from "@reeve/contract";
import { monthOf } from "@reeve/contract/rules";

export interface RowGroup {
  readonly name: string;
  readonly rows: readonly RegisterRow[];
}

const grouped = (
  rows: readonly RegisterRow[],
  nameOf: (row: RegisterRow) => string,
): readonly RowGroup[] => {
  const groups: { readonly name: string; readonly rows: RegisterRow[] }[] = [];

  for (const row of rows) {
    const name = nameOf(row);
    const last = groups.at(-1);

    if (last?.name === name) {
      last.rows.push(row);
    } else {
      groups.push({ name, rows: [row] });
    }
  }

  return groups;
};

export const byMonth = (rows: readonly RegisterRow[]): readonly RowGroup[] =>
  grouped(rows, ({ date }) => monthOf(date));

export const byDay = (rows: readonly RegisterRow[]): readonly RowGroup[] =>
  grouped(rows, ({ date }) => date);
