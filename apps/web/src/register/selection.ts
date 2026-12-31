import type { RegisterRow } from "@reeve/contract";
import { Schema } from "effect";

export const SelectionSchema = Schema.Array(
  Schema.Struct({ id: Schema.String, account: Schema.String }),
);

export type Selection = typeof SelectionSchema.Type;

type Selectable = Pick<RegisterRow, "accountId" | "transactionId">;

export const isSelected = (selection: Selection, { transactionId }: Selectable): boolean =>
  selection.some(({ id }) => id === transactionId);

const added = (selection: Selection, rows: readonly Selectable[]): Selection => {
  const next = new Map(selection.map((each) => [each.id, each]));

  for (const { accountId, transactionId } of rows) {
    if (!next.has(transactionId)) {
      next.set(transactionId, { id: transactionId, account: accountId });
    }
  }

  return [...next.values()];
};

export const selectRows = (rows: readonly Selectable[]): Selection => added([], rows);

export const toggleRows = (selection: Selection, rows: readonly Selectable[]): Selection => {
  const ids = new Set(rows.map(({ transactionId }) => transactionId));

  return rows.every((row) => isSelected(selection, row))
    ? selection.filter(({ id }) => !ids.has(id))
    : added(selection, rows);
};

export const selectionInput = (selection: Selection) => ({
  ids: selection.map(({ id }) => id),
  accountOf: selection,
});
