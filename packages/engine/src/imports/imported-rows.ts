import { dayToInt } from "@reeve/contract/rules";
import { sql } from "drizzle-orm";
import { newId } from "../book.ts";
import type { Db } from "../db/open.ts";
import * as t from "../db/schema.ts";
import { filled } from "./filled.ts";
import type { RowToImport } from "./reconcile.ts";

type Row = typeof t.importedRows.$inferInsert;

const asWritten = (accountId: string, row: RowToImport) => ({
  accountId,
  date: dayToInt(row.date),
  amount: row.amount,
  payee: filled((filled(row.importedPayee) ?? filled(row.payee))?.trim()),
  notes: filled(row.notes),
});

const keyOf = ({ accountId, amount, date, notes, payee }: Omit<Row, "id" | "transactionId">) =>
  JSON.stringify([accountId, date, amount, payee, notes]);

export const importedRows = (db: Db) => {
  const unread = new Map<string, string[]>();
  const known = new Set<string>();
  const daysOf = new Map<string, Set<number>>();
  for (const row of db
    .select()
    .from(t.importedRows)
    .orderBy(sql`rowid`)
    .all()) {
    const key = keyOf(row);
    const ids = unread.get(key) ?? [];
    ids.push(row.transactionId);
    unread.set(key, ids);
    known.add(`${row.transactionId} ${key}`);
    const side = `${row.transactionId} ${row.accountId}`;
    daysOf.set(side, (daysOf.get(side) ?? new Set()).add(row.date));
  }
  return {
    find: <Found>(
      account: string,
      row: RowToImport,
      read: (transactionId: string) => Found | null,
    ): Found | null => {
      const ids = unread.get(keyOf(asWritten(account, row))) ?? [];
      while (ids.length > 0) {
        const found = read(ids.shift() ?? "");
        if (found !== null) {
          return found;
        }
      }
      return null;
    },
    isOpenOn: (transactionId: string, account: string, date: string) =>
      daysOf.get(`${transactionId} ${account}`)?.has(dayToInt(date)) ?? true,
    add: (account: string, row: RowToImport, transactionId: string) => {
      const written = asWritten(account, row);
      if (!known.has(`${transactionId} ${keyOf(written)}`)) {
        db.insert(t.importedRows)
          .values({ id: newId(), transactionId, ...written })
          .run();
      }
    },
  };
};

export type ImportedRows = ReturnType<typeof importedRows>;
