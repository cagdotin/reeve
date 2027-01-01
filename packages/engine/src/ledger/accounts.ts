import type { Account, LedgerAccount } from "@reeve/contract";
import { today } from "@reeve/contract/rules";
import { asc, eq, sql } from "drizzle-orm";
import { invalid, newId, notesOf, systemAccount } from "../book.ts";
import type { Book } from "../book.ts";
import type { Db } from "../db/open.ts";
import * as t from "../db/schema.ts";
import { insertTransaction, reconcileCleared } from "./postings.ts";
import { nowMillis } from "../clock.ts";
import type { BookInput } from "../handler.ts";
import { nextPlace, reorder } from "./order.ts";
import { namesOfAccount } from "./account-references.ts";
import { changeRow } from "../db/change.ts";
import { balanceAccount, balanceAccounts, isBalance, accountRow } from "./account-row.ts";
import type { BalanceAccountRow } from "./account-row.ts";

interface Totals {
  readonly balance: number;
  readonly cleared: number;
}

const totalsByAccount = (db: Db): Map<string, Totals> =>
  new Map(
    db
      .select({
        id: t.postings.accountId,
        balance: sql<number>`coalesce(sum(${t.postings.amount}), 0)`,
        cleared: sql<number>`coalesce(sum(case when ${t.postings.cleared} then ${t.postings.amount} else 0 end), 0)`,
      })
      .from(t.postings)
      .groupBy(t.postings.accountId)
      .all()
      .map((row) => [row.id, { balance: row.balance, cleared: row.cleared }]),
  );

const toAccount = (
  row: BalanceAccountRow,
  totals: Map<string, Totals>,
  notes: Map<string, string>,
): Account => {
  const total = totals.get(row.id) ?? { balance: 0, cleared: 0 };
  return {
    id: row.id,
    name: row.name,
    type: row.type,
    onBudget: row.onBudget,
    closed: row.closed,
    sortOrder: row.sortOrder,
    balance: total.balance,
    cleared: total.cleared,
    uncleared: total.balance - total.cleared,
    notes: notes.get(row.id) ?? null,
    empty: !totals.has(row.id),
  };
};

export const listAccounts = (book: Book, options: BookInput<"list_accounts"> = {}): Account[] => {
  const rows = book.db
    .select()
    .from(t.accounts)
    .where(balanceAccounts)
    .orderBy(asc(t.accounts.closed), asc(t.accounts.onBudget), asc(t.accounts.sortOrder))
    .all()
    .filter(isBalance)
    .filter((row) => options.closed === true || !row.closed)
    .toSorted((a, b) => Number(b.onBudget) - Number(a.onBudget) || a.sortOrder - b.sortOrder);
  const totals = totalsByAccount(book.db);
  const notes = notesOf(book.db);
  return rows.map((row) => toAccount(row, totals, notes));
};

const getAccount = (book: Book, id: string): Account =>
  toAccount(balanceAccount(book.db, id), totalsByAccount(book.db), notesOf(book.db));

export const listLedgerAccounts = (book: Book): LedgerAccount[] =>
  book.db
    .select()
    .from(t.accounts)
    .orderBy(asc(t.accounts.type), asc(t.accounts.sortOrder))
    .all()
    .map((row) => ({
      id: row.id,
      name: row.name,
      type: row.type,
      onBudget: row.onBudget,
      closed: row.closed,
      system: row.system,
      groupId: row.groupId,
    }));

export const postStartingBalance = (
  db: Db,
  account: string,
  amount: number,
  date: string,
  notes: string | null = null,
) =>
  insertTransaction(db, {
    date,
    payee: "Starting Balance",
    notes,
    postings: [
      { account, amount, cleared: true },
      { account: systemAccount(db, "opening"), amount: -amount, cleared: true },
    ],
  });

export const createAccount = (book: Book, input: BookInput<"create_account">): Account => {
  const id = newId();
  book.db
    .insert(t.accounts)
    .values({
      id,
      name: input.name.trim(),
      type: input.type ?? "asset",
      onBudget: input.onBudget ?? true,
      sortOrder: nextPlace(book.db, t.accounts, t.accounts.sortOrder, balanceAccounts),
      createdAt: nowMillis(),
    })
    .run();

  if (input.balance !== undefined && input.balance !== 0) {
    postStartingBalance(book.db, id, input.balance, input.date ?? today());
  }
  return getAccount(book, id);
};

export const updateAccount = (book: Book, input: BookInput<"update_account">): Account => {
  balanceAccount(book.db, input.id);
  changeRow(book.db, t.accounts, input.id, {
    name: input.name?.trim(),
    onBudget: input.onBudget,
  });
  return getAccount(book, input.id);
};

export const moveAccount = (book: Book, input: BookInput<"move_account">) => {
  balanceAccount(book.db, input.id);
  const ids = listAccounts(book, { closed: true }).map((account) => account.id);
  for (const [index, id] of reorder(ids, input.id, input.before).entries()) {
    changeRow(book.db, t.accounts, id, { sortOrder: index + 1 });
  }
  return listAccounts(book);
};

const closingTarget = (db: Db, name: string, input: BookInput<"close_account">): string => {
  if (input.transferAccount !== undefined) {
    return balanceAccount(db, input.transferAccount).id;
  }
  if (input.category !== undefined) {
    return accountRow(db, input.category).id;
  }
  return invalid(`${name} still holds a balance: name transferAccount or category to move it to`);
};

export const closeAccount = (book: Book, input: BookInput<"close_account">) => {
  const row = balanceAccount(book.db, input.id);
  const { balance } = getAccount(book, input.id);
  if (balance !== 0) {
    const target = closingTarget(book.db, row.name, input);
    if (target === input.id) {
      invalid("An account cannot close into itself");
    }
    insertTransaction(book.db, {
      date: today(),
      payee: null,
      notes: `Closing ${row.name}`,
      postings: [
        { account: input.id, amount: -balance, cleared: true },
        { account: target, amount: balance, cleared: true },
      ],
    });
  }
  changeRow(book.db, t.accounts, input.id, { closed: true });
  return { id: input.id };
};

export const reopenAccount = (book: Book, id: string): Account => {
  balanceAccount(book.db, id);
  changeRow(book.db, t.accounts, id, { closed: false });
  return getAccount(book, id);
};

export const deleteAccount = (book: Book, id: string) => {
  const { name } = balanceAccount(book.db, id);
  if (!getAccount(book, id).empty) {
    invalid(`${name} has transactions, so it cannot be deleted: close it with close_account`);
  }
  const named = namesOfAccount(book.db, id);
  if (named.length > 0) {
    invalid(
      `${name} cannot be deleted while it is named by ${new Intl.ListFormat("en").format(named)}: change or delete those first`,
    );
  }
  book.db.delete(t.notes).where(eq(t.notes.id, id)).run();
  book.db.delete(t.accounts).where(eq(t.accounts.id, id)).run();
  return { deleted: id };
};

export const reconcileAccount = (book: Book, input: BookInput<"reconcile_account">) => {
  const account = getAccount(book, input.id);
  const difference = input.balance - account.cleared;
  if (difference !== 0 && input.adjust !== true) {
    invalid(
      `The cleared balance is ${account.cleared}, ${difference} away from the statement; clear the missing transactions, or pass adjust to add an adjustment`,
    );
  }

  if (difference !== 0) {
    insertTransaction(book.db, {
      date: input.date ?? today(),
      payee: "Reconciliation balance adjustment",
      notes: null,
      postings: [
        { account: input.id, amount: difference, cleared: true },
        { account: systemAccount(book.db, "uncategorized"), amount: -difference },
      ],
    });
  }

  return {
    reconciled: reconcileCleared(book.db, input.id),
    adjustment: difference === 0 ? null : difference,
  };
};
