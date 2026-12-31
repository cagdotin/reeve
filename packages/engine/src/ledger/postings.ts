import type { PostingInput } from "@reeve/contract";
import { dayToInt, FULL_YEAR_NEEDED, hasFullYear, isBalanced } from "@reeve/contract/rules";
import { and, asc, eq, inArray } from "drizzle-orm";
import { invalid, newId } from "../book.ts";
import { nowMillis } from "../clock.ts";
import { changeRow } from "../db/change.ts";
import type { Db } from "../db/open.ts";
import * as t from "../db/schema.ts";
import { defined } from "../defined.ts";
import { accountRow, isBalance, isCategory } from "./account-row.ts";
import { payeeIdFor } from "./payees.ts";

type PostingRow = typeof t.postings.$inferSelect;

interface NewTransaction {
  readonly date: string;
  readonly payee: string | null;
  readonly notes: string | null;
  readonly postings: readonly (PostingInput & {
    readonly reconciled?: boolean;
    readonly importedId?: string | null;
  })[];
  readonly scheduleId?: string | null;
  readonly importedPayee?: string | null;
}

export const checkNamedCategory = (db: Db, { category }: PostingInput): boolean => {
  if (category === undefined || category === null) {
    return false;
  }
  const named = accountRow(db, category);
  if (!isCategory(named)) {
    invalid(`${named.name} is not a category`);
  }
  return true;
};

const checkBalance = (postings: readonly { readonly amount: number }[]) => {
  if (postings.length < 2) {
    invalid("A transaction needs at least two postings");
  }
  if (!isBalanced(postings.map((posting) => posting.amount))) {
    invalid("The postings of a transaction must sum to zero");
  }
};

const checkPostings = (db: Db, postings: readonly PostingInput[]) => {
  checkBalance(postings);
  const rows = postings.map((posting) => accountRow(db, posting.account));
  const touchesBudget = rows.some((row) => isBalance(row) && row.onBudget);
  for (const [index, posting] of postings.entries()) {
    const row = defined(rows[index]);
    if (checkNamedCategory(db, posting)) {
      if (!isBalance(row) || row.onBudget) {
        invalid("Only an off-budget account's posting can name a category");
      }
      if (!touchesBudget) {
        invalid("A category counts only on a transfer from a budget account");
      }
    }
  }
};

export const storedDay = (day: string) =>
  hasFullYear(day) ? dayToInt(day) : invalid(`${day}: ${FULL_YEAR_NEEDED}`);

export const insertTransaction = (db: Db, input: NewTransaction, id: string = newId()): string => {
  checkPostings(db, input.postings);
  db.insert(t.transactions)
    .values({
      id,
      date: storedDay(input.date),
      payeeId: payeeIdFor(db, input.payee),
      notes: input.notes,
      scheduleId: input.scheduleId ?? null,
      importedPayee: input.importedPayee ?? null,
      createdAt: nowMillis(),
    })
    .run();

  for (const [index, posting] of input.postings.entries()) {
    db.insert(t.postings)
      .values({
        id: newId(),
        transactionId: id,
        accountId: posting.account,
        amount: posting.amount,
        memo: posting.memo ?? null,
        categoryId: posting.category ?? null,
        cleared: posting.cleared ?? false,
        reconciled: posting.reconciled ?? false,
        sortOrder: index,
        importedId: posting.importedId ?? null,
      })
      .run();
  }
  return id;
};

export const postingsOf = (db: Db, id: string): PostingRow[] =>
  db
    .select()
    .from(t.postings)
    .where(eq(t.postings.transactionId, id))
    .orderBy(asc(t.postings.sortOrder))
    .all();

export const continuedPostings = (
  old: readonly PostingRow[],
  postings: readonly PostingInput[],
): (PostingRow | undefined)[] => {
  const free = old.toSorted((a, b) => Number(b.reconciled) - Number(a.reconciled));
  const take = (matches: (row: PostingRow) => boolean) => {
    const index = free.findIndex(matches);
    return index === -1 ? undefined : free.splice(index, 1)[0];
  };
  const same = postings.map((posting) =>
    take((row) => row.accountId === posting.account && row.amount === posting.amount),
  );
  if (free.some((row) => row.reconciled)) {
    invalid("The posting is reconciled: its amount and account cannot change");
  }
  return postings.map(
    (posting, index) => same[index] ?? take((row) => row.accountId === posting.account),
  );
};

export const replacePostings = (db: Db, id: string, postings: readonly PostingInput[]) => {
  checkPostings(db, postings);
  const continued = continuedPostings(postingsOf(db, id), postings);
  db.delete(t.postings).where(eq(t.postings.transactionId, id)).run();
  for (const [index, posting] of postings.entries()) {
    const before = continued[index];
    db.insert(t.postings)
      .values({
        id: before?.id ?? newId(),
        transactionId: id,
        accountId: posting.account,
        amount: posting.amount,
        memo: posting.memo === undefined ? (before?.memo ?? null) : posting.memo,
        categoryId: posting.category ?? null,
        cleared: posting.cleared ?? before?.cleared ?? false,
        reconciled: before?.reconciled ?? false,
        sortOrder: index,
        importedId: before?.importedId ?? null,
      })
      .run();
  }
};

type Named = Pick<PostingRow, "id">;

export const absorbTransaction = (
  db: Db,
  {
    into,
    from,
    gives,
    takes,
  }: {
    readonly into: string;
    readonly from: string;
    readonly gives: readonly Named[];
    readonly takes: readonly Named[];
  },
) => {
  const among = (postings: readonly Named[]) =>
    inArray(
      t.postings.id,
      postings.map((posting) => posting.id),
    );
  db.delete(t.postings).where(among(gives)).run();
  db.update(t.postings).set({ transactionId: into }).where(among(takes)).run();
  db.delete(t.transactions).where(eq(t.transactions.id, from)).run();
  if (gives.length > 0 || takes.length > 0) {
    checkBalance(postingsOf(db, into));
  }
};

export const markPosting = (
  db: Db,
  id: string,
  {
    cleared,
    reconciled,
    importedId,
    categoryId,
    sortOrder,
  }: Partial<
    Pick<PostingRow, "cleared" | "reconciled" | "importedId" | "categoryId" | "sortOrder">
  >,
) => {
  changeRow(db, t.postings, id, { cleared, reconciled, importedId, categoryId, sortOrder });
};

export const reconcileCleared = (db: Db, account: string): number =>
  Number(
    db
      .update(t.postings)
      .set({ reconciled: true })
      .where(
        and(
          eq(t.postings.accountId, account),
          eq(t.postings.cleared, true),
          eq(t.postings.reconciled, false),
        ),
      )
      .run().changes,
  );

export const movePostings = (
  db: Db,
  { from, to }: { readonly from: string; readonly to: string },
) => {
  db.update(t.postings).set({ accountId: to }).where(eq(t.postings.accountId, from)).run();
  db.update(t.postings).set({ categoryId: to }).where(eq(t.postings.categoryId, from)).run();
};
