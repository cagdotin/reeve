import { dayToInt } from "@reeve/contract/rules";
import { sql } from "drizzle-orm";
import type { Db } from "../db/open.ts";
import * as t from "../db/schema.ts";
import { filled } from "./filled.ts";
import type { RowToImport } from "./reconcile.ts";

type Row = typeof t.importedRows.$inferSelect;

const asWritten = (accountId: string, row: RowToImport) => ({
  accountId,
  date: dayToInt(row.date),
  amount: row.amount,
  payee: filled((filled(row.importedPayee) ?? filled(row.payee))?.trim()),
  notes: filled(row.notes),
  importedId: filled(row.importedId),
});

const LINE_OF_REFERENCE = /:[0-9a-f]{16}$/u;

export const referenceOf = (importedId: string) => importedId.replace(LINE_OF_REFERENCE, "");

export const isSameLine = (one: string | null, other: string | null) =>
  one === other ||
  (one !== null && other !== null && (one === referenceOf(other) || other === referenceOf(one)));

const keyOf = (row: Omit<Row, "id" | "transactionId">) =>
  JSON.stringify([
    row.accountId,
    row.date,
    row.amount,
    row.payee,
    row.notes,
    row.importedId === null ? null : referenceOf(row.importedId),
  ]);

export const importedRows = (db: Db) => {
  const unread = new Map<string, Row[]>();
  const known = new Set<string>();
  const daysWithoutId = new Map<string, Set<number>>();
  const withId = new Set<string>();
  for (const row of db.select().from(t.importedRows).orderBy(t.importedRows.id).all()) {
    const key = keyOf(row);
    const alike = unread.get(key) ?? [];
    alike.push(row);
    unread.set(key, alike);
    known.add(`${row.transactionId} ${key}`);
    const side = `${row.transactionId} ${row.accountId}`;
    if (row.importedId === null) {
      daysWithoutId.set(side, (daysWithoutId.get(side) ?? new Set()).add(row.date));
    } else {
      withId.add(side);
    }
  }
  return {
    find: <Found>(
      account: string,
      row: RowToImport,
      read: (transactionId: string) => Found | null,
    ): Found | null => {
      const written = asWritten(account, row);
      const alike = unread.get(keyOf(written)) ?? [];
      for (const [place, each] of alike.entries()) {
        const found = isSameLine(each.importedId, written.importedId)
          ? read(each.transactionId)
          : null;
        if (found !== null) {
          alike.splice(place, 1);
          return found;
        }
      }
      return null;
    },
    isOpenTo: (transactionId: string, account: string, row: RowToImport) => {
      const side = `${transactionId} ${account}`;
      return filled(row.importedId) === null
        ? (daysWithoutId.get(side)?.has(dayToInt(row.date)) ?? true)
        : !withId.has(side);
    },
    holds: (transactionId: string, account: string) => {
      const side = `${transactionId} ${account}`;
      return daysWithoutId.has(side) || withId.has(side);
    },
    add: (account: string, row: RowToImport, transactionId: string) => {
      const written = asWritten(account, row);
      if (!known.has(`${transactionId} ${keyOf(written)}`)) {
        db.insert(t.importedRows)
          .values({ transactionId, ...written })
          .run();
      }
    },
    leaveOutOfUndo: () => {
      db.run(
        sql`DELETE FROM undo_log WHERE statement LIKE 'DELETE FROM "imported_rows" %'
          AND (stack, group_id) = (SELECT stack, group_id FROM undo_state WHERE active = 1)`,
      );
    },
  };
};

export type ImportedRows = ReturnType<typeof importedRows>;
