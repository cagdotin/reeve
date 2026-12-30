import { Schema } from "effect";
import type { PostingInput, SplitInput, Transaction } from "@reeve/contract";
import { dayToInt, intToDay, isBalanced } from "@reeve/contract/rules";
import { InvalidRequest } from "@reeve/contract";
import { and, asc, eq, inArray } from "drizzle-orm";
import { invalid, newId, notFound, systemAccount } from "../book.ts";
import type { Book } from "../book.ts";
import type { Db } from "../db/open.ts";
import * as t from "../db/schema.ts";
import { learnCategories } from "../rules/learn.ts";
import { runRules } from "../rules/run.ts";
import type { EntryContext } from "../rules/run.ts";
import { payeeIdFor } from "./payees.ts";
import { defined } from "../defined.ts";
import { nowMillis } from "../clock.ts";

type AccountRow = typeof t.accounts.$inferSelect;

type PostingRow = typeof t.postings.$inferSelect;

export interface EntryDraft {
  readonly date: string;
  readonly account: string;
  readonly amount: number;
  readonly payee: string | null;
  readonly category: string | null;
  readonly transferAccount: string | null;
  readonly splits: readonly SplitInput[] | null;
  readonly notes: string | null;
  readonly cleared: boolean;
  readonly importedPayee: string | null;
  readonly importedId: string | null;
  readonly scheduleId: string | null;
}

export interface NewTransaction {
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

const account = (db: Db, id: string): AccountRow =>
  db.select().from(t.accounts).where(eq(t.accounts.id, id)).get() ?? notFound("account", id);

const isBalanceAccount = (row: AccountRow) => row.type === "asset" || row.type === "liability";

const isCategory = (row: AccountRow) =>
  (row.type === "expense" || row.type === "income") && row.system === null;

const checkPostings = (db: Db, postings: readonly PostingInput[]) => {
  if (postings.length < 2) {
    invalid("A transaction needs at least two postings");
  }

  if (!isBalanced(postings.map((posting) => posting.amount))) {
    invalid("The postings of a transaction must sum to zero");
  }

  const rows = postings.map((posting) => account(db, posting.account));
  const touchesBudget = rows.some((row) => isBalanceAccount(row) && row.onBudget);

  for (const [index, posting] of postings.entries()) {
    const row = defined(rows[index]);

    if (posting.category !== undefined && posting.category !== null) {
      const category = account(db, posting.category);

      if (!isCategory(category)) {
        invalid(`${category.name} is not a category`);
      }

      if (!isBalanceAccount(row) || row.onBudget) {
        invalid("Only an off-budget account's posting can name a category");
      }

      if (!touchesBudget) {
        invalid("A category counts only on a transfer from a budget account");
      }
    }
  }
};

export const insertTransaction = (db: Db, input: NewTransaction, id: string = newId()): string => {
  checkPostings(db, input.postings);
  db.insert(t.transactions)
    .values({
      id,
      date: dayToInt(input.date),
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

const counterPosting = (
  db: Db,
  from: AccountRow,
  line: {
    readonly category?: string | null | undefined;
    readonly transferAccount?: string | null | undefined;
    readonly amount: number;
    readonly memo?: string | null | undefined;
  },
  held: ReadonlySet<string>,
  uncategorized: () => string,
): PostingInput => {
  const amount = -line.amount;
  const memo = line.memo === undefined ? {} : { memo: line.memo };

  if (line.transferAccount !== undefined && line.transferAccount !== null) {
    const to = account(db, line.transferAccount);

    if (!isBalanceAccount(to)) {
      invalid(`${to.name} is not an account to transfer to`);
    }

    if (to.id === from.id) {
      invalid("An account cannot transfer to itself");
    }

    const crossesBudget = from.onBudget !== to.onBudget;
    const category = crossesBudget ? (line.category ?? null) : null;

    if (category !== null) {
      return to.onBudget
        ? invalid("Name the category from the budget account's side")
        : { account: to.id, amount, ...memo, category };
    }

    return { account: to.id, amount, ...memo };
  }

  if (line.category !== undefined && line.category !== null) {
    const category = account(db, line.category);

    if (!isCategory(category) && !held.has(category.id)) {
      invalid(`${category.name} is not a category`);
    }

    return { account: category.id, amount, ...memo };
  }

  return { account: uncategorized(), amount, ...memo };
};

export const entryPostings = (
  db: Db,
  draft: EntryDraft,
  held: ReadonlySet<string> = new Set(),
  uncategorized: () => string = () => systemAccount(db, "uncategorized"),
): PostingInput[] => {
  const own = account(db, draft.account);

  if (!isBalanceAccount(own)) {
    invalid(`${own.name} is not an asset or liability account`);
  }

  const lines =
    draft.splits !== null && draft.splits.length > 0
      ? draft.splits
      : [
          {
            category: draft.category,
            transferAccount: draft.transferAccount,
            amount: draft.amount,
          },
        ];

  const total = lines.reduce((sum, line) => sum + line.amount, 0);

  if (total !== draft.amount) {
    invalid(`The split lines sum to ${total}, not the transaction's ${draft.amount}`);
  }

  return [
    { account: own.id, amount: draft.amount, cleared: draft.cleared },
    ...lines.map((line) => counterPosting(db, own, line, held, uncategorized)),
  ];
};

export const getTransaction = (db: Db, id: string): Transaction => {
  const row =
    db
      .select({ tx: t.transactions, payee: t.payees.name })
      .from(t.transactions)
      .leftJoin(t.payees, eq(t.payees.id, t.transactions.payeeId))
      .where(eq(t.transactions.id, id))
      .get() ?? notFound("transaction", id);

  const postings = db
    .select()
    .from(t.postings)
    .where(eq(t.postings.transactionId, id))
    .orderBy(asc(t.postings.sortOrder))
    .all();

  return {
    id: row.tx.id,
    date: intToDay(row.tx.date),
    payeeId: row.tx.payeeId,
    payee: row.payee,
    notes: row.tx.notes,
    scheduleId: row.tx.scheduleId,
    importedPayee: row.tx.importedPayee,
    postings: postings.map((posting) => ({
      id: posting.id,
      accountId: posting.accountId,
      amount: posting.amount,
      memo: posting.memo,
      categoryId: posting.categoryId,
      cleared: posting.cleared,
      reconciled: posting.reconciled,
      importedId: posting.importedId,
    })),
  };
};

const nullable = <A>(value: A | null | undefined): A | null => value ?? null;

const CHECKED_ONLY = "uncategorized";

export const moneyLeftUndone = (
  db: Db,
  entry: EntryDraft,
  ruled: EntryDraft,
  existing?: string,
): EntryDraft => {
  try {
    if (existing === undefined) {
      entryPostings(db, ruled, undefined, () => CHECKED_ONLY);
    } else {
      continuedPostings(
        postingsOf(db, existing),
        entryPostings(db, ruled, heldAccounts(db, existing)),
      );
    }

    return ruled;
  } catch (error) {
    if (!Schema.is(InvalidRequest)(error)) {
      throw error;
    }

    return {
      ...ruled,
      account: entry.account,
      amount: entry.amount,
      category: entry.category,
      transferAccount: entry.transferAccount,
      splits: entry.splits,
    };
  }
};

const isIdHeld = (db: Db, { account: id, importedId }: EntryDraft) =>
  importedId !== null &&
  db
    .select({ id: t.postings.id })
    .from(t.postings)
    .where(and(eq(t.postings.accountId, id), eq(t.postings.importedId, importedId)))
    .get() !== undefined;

export const addEntry = (
  db: Db,
  entry: EntryDraft,
  {
    keepCategory = false,
    context,
  }: { readonly keepCategory?: boolean; readonly context?: EntryContext } = {},
): string | null => {
  const result = runRules(db, entry, context);

  if (result === null) {
    return null;
  }

  const ruled = moneyLeftUndone(
    db,
    entry,
    keepCategory && entry.category !== null
      ? {
          ...result,
          category: entry.category,
          transferAccount: entry.transferAccount,
          splits: entry.splits,
        }
      : result,
  );

  const [own, ...lines] = entryPostings(db, ruled);

  return insertTransaction(db, {
    date: ruled.date,
    payee: ruled.payee,
    notes: ruled.notes,
    postings: [
      { ...defined(own), importedId: isIdHeld(db, ruled) ? null : ruled.importedId },
      ...lines,
    ],
    scheduleId: ruled.scheduleId,
    importedPayee: ruled.importedPayee,
  });
};

export const createTransaction = (
  book: Book,
  input: {
    readonly date: string;
    readonly account: string;
    readonly amount: number;
    readonly payee?: string | null;
    readonly category?: string | null;
    readonly transferAccount?: string | null;
    readonly splits?: readonly SplitInput[];
    readonly notes?: string | null;
    readonly cleared?: boolean;
  },
): Transaction => {
  const id = addEntry(
    book.db,
    {
      date: input.date,
      account: input.account,
      amount: input.amount,
      payee: nullable(input.payee),
      category: nullable(input.category),
      transferAccount: nullable(input.transferAccount),
      splits: nullable(input.splits),
      notes: nullable(input.notes),
      cleared: input.cleared ?? false,
      importedPayee: null,
      importedId: null,
      scheduleId: null,
    },
    { keepCategory: true },
  );

  if (id === null) {
    return invalid("A rule deleted the transaction");
  }

  learnCategories(book.db, [id]);

  return getTransaction(book.db, id);
};

export const createJournalEntry = (
  book: Book,
  input: {
    readonly date: string;
    readonly payee?: string | null;
    readonly notes?: string | null;
    readonly postings: readonly PostingInput[];
  },
): Transaction =>
  getTransaction(
    book.db,
    insertTransaction(book.db, {
      date: input.date,
      payee: nullable(input.payee),
      notes: nullable(input.notes),
      postings: input.postings,
    }),
  );

const postingsOf = (db: Db, id: string): PostingRow[] =>
  db
    .select()
    .from(t.postings)
    .where(eq(t.postings.transactionId, id))
    .orderBy(asc(t.postings.sortOrder))
    .all();

const continuedPostings = (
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

const replacePostings = (db: Db, id: string, postings: readonly PostingInput[]) => {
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

export const heldAccounts = (db: Db, id: string): ReadonlySet<string> =>
  new Set(
    postingsOf(db, id)
      .map((posting) => account(db, posting.accountId))
      .filter((row) => row.system !== null)
      .map((row) => row.id),
  );

export const draftFrom = (db: Db, id: string, accountId: string): EntryDraft => {
  const tx = getTransaction(db, id);
  const own = tx.postings.find((posting) => posting.accountId === accountId);

  if (own === undefined) {
    return invalid("The transaction has no posting in that account");
  }

  const others = tx.postings.filter((posting) => posting !== own);

  const lines = others.map((posting) => {
    const row = account(db, posting.accountId);

    if (isBalanceAccount(row)) {
      return {
        transferAccount: row.id,
        category: posting.categoryId,
        amount: -posting.amount,
        memo: posting.memo,
      };
    }

    if (row.system === "uncategorized") {
      return { category: null, amount: -posting.amount, memo: posting.memo };
    }

    return { category: row.id, amount: -posting.amount, memo: posting.memo };
  });

  const single = lines.length === 1 ? defined(lines[0]) : null;

  return {
    date: tx.date,
    account: accountId,
    amount: own.amount,
    payee: tx.payee,
    category: single?.category ?? null,
    transferAccount: single !== null && "transferAccount" in single ? single.transferAccount : null,
    splits: single === null ? lines : null,
    notes: tx.notes,
    cleared: own.cleared,
    importedPayee: tx.importedPayee,
    importedId: own.importedId,
    scheduleId: tx.scheduleId,
  };
};

export interface TransactionChange {
  readonly id: string;
  readonly account?: string;
  readonly date?: string;
  readonly payee?: string | null;
  readonly notes?: string | null;
  readonly amount?: number;
  readonly category?: string | null;
  readonly transferAccount?: string | null;
  readonly splits?: readonly SplitInput[];
  readonly cleared?: boolean;
  readonly postings?: readonly PostingInput[];
}

const REGISTER_FIELDS = ["amount", "category", "transferAccount", "splits", "cleared"] as const;

export const updateTransaction = (
  book: Book,
  change: TransactionChange,
  { learn = true }: { readonly learn?: boolean } = {},
): Transaction => {
  const result = changeTransaction(book, change);

  const categorized =
    (change.category !== undefined && change.category !== null) ||
    change.splits?.some((line) => line.category !== undefined && line.category !== null) === true;

  if (learn && categorized) {
    learnCategories(book.db, [change.id]);
  }

  return result;
};

const linesKey = (draft: EntryDraft) =>
  JSON.stringify([
    draft.amount,
    draft.category,
    draft.transferAccount,
    draft.splits?.map((line) => [
      line.category ?? null,
      line.transferAccount ?? null,
      line.amount,
      line.memo ?? null,
    ]) ?? null,
  ]);

const sameLines = (a: EntryDraft, b: EntryDraft) => linesKey(a) === linesKey(b);

const updateHeader = (db: Db, change: TransactionChange) => {
  const header: Partial<typeof t.transactions.$inferInsert> = {};

  if (change.date !== undefined) {
    header.date = dayToInt(change.date);
  }

  if (change.payee !== undefined) {
    header.payeeId = payeeIdFor(db, change.payee);
  }

  if (change.notes !== undefined) {
    header.notes = change.notes;
  }

  if (Object.keys(header).length > 0) {
    db.update(t.transactions).set(header).where(eq(t.transactions.id, change.id)).run();
  }
};

const nextCategory = (draft: EntryDraft, change: TransactionChange): string | null => {
  if (change.category !== undefined) {
    return change.category;
  }

  const movesToAnotherAccount =
    change.transferAccount !== undefined && change.transferAccount !== draft.transferAccount;

  return movesToAnotherAccount ? null : draft.category;
};

const nextSplits = (draft: EntryDraft, change: TransactionChange): readonly SplitInput[] | null => {
  if (change.splits !== undefined) {
    return change.splits;
  }

  const switchesToSingle = change.category !== undefined || change.transferAccount !== undefined;

  return switchesToSingle ? null : draft.splits;
};

const nextDraft = (draft: EntryDraft, change: TransactionChange): EntryDraft => ({
  ...draft,
  amount: change.amount ?? draft.amount,
  category: nextCategory(draft, change),
  transferAccount:
    change.transferAccount === undefined ? draft.transferAccount : change.transferAccount,
  splits: nextSplits(draft, change),
  cleared: change.cleared ?? draft.cleared,
});

const changeTransaction = (book: Book, change: TransactionChange): Transaction => {
  const { db } = book;
  const current = getTransaction(db, change.id);
  updateHeader(db, change);

  if (change.postings !== undefined) {
    for (const posting of change.postings) {
      account(db, posting.account);
    }

    replacePostings(db, change.id, change.postings);

    return getTransaction(db, change.id);
  }

  const touchesRegister = REGISTER_FIELDS.some((field) => change[field] !== undefined);

  if (!touchesRegister) {
    return getTransaction(db, change.id);
  }

  if (change.account === undefined) {
    return invalid("Name the account whose register is edited");
  }

  const draft = draftFrom(db, change.id, change.account);
  const next = nextDraft(draft, change);

  if (sameLines(next, draft)) {
    if (next.cleared !== draft.cleared) {
      db.update(t.postings)
        .set({ cleared: next.cleared })
        .where(
          eq(
            t.postings.id,
            defined(current.postings.find((p) => p.accountId === change.account)).id,
          ),
        )
        .run();
    }

    return getTransaction(db, change.id);
  }

  if (next.splits !== null && change.amount !== undefined && change.splits === undefined) {
    invalid("Give the split lines again with the new amount");
  }

  const postings = postingsOf(db, change.id);
  const position = postings.findIndex((posting) => posting.accountId === change.account);
  const own = defined(postings[position]);
  const [ownPosting, ...lines] = entryPostings(db, next, heldAccounts(db, change.id));

  const fromBudget = lines.some((line) => {
    const row = account(db, line.account);

    return isBalanceAccount(row) && row.onBudget;
  });

  const ownCategory =
    next.transferAccount === draft.transferAccount && fromBudget ? own.categoryId : null;

  replacePostings(
    db,
    change.id,
    lines.toSpliced(position, 0, { ...defined(ownPosting), category: ownCategory }),
  );

  return getTransaction(db, change.id);
};

export const updateTransactions = (
  book: Book,
  input: Omit<TransactionChange, "id" | "amount" | "splits" | "transferAccount" | "postings"> & {
    readonly ids: readonly string[];
    readonly accountOf?: readonly { readonly id: string; readonly account: string }[];
  },
): Transaction[] => {
  const { ids, accountOf = [], ...change } = input;
  const seenFrom = new Map(accountOf.map((each) => [each.id, each.account]));

  return ids.map((id) => {
    const register = seenFrom.get(id);

    return updateTransaction(
      book,
      register === undefined ? { ...change, id } : { ...change, id, account: register },
    );
  });
};

export const reconciledTransactions = (db: Db, ids: readonly string[]): ReadonlySet<string> =>
  new Set(
    db
      .select({ id: t.postings.transactionId })
      .from(t.postings)
      .where(and(inArray(t.postings.transactionId, [...ids]), eq(t.postings.reconciled, true)))
      .all()
      .map((row) => row.id),
  );

export const deleteConfirmed = (
  book: Book,
  input: { readonly ids: readonly string[]; readonly confirmReconciled?: boolean },
) => {
  const reconciled = reconciledTransactions(book.db, input.ids).size;

  if (reconciled > 0 && input.confirmReconciled !== true) {
    invalid(
      `${reconciled} of these transactions ${reconciled === 1 ? "is" : "are"} reconciled: pass confirmReconciled to delete anyway`,
    );
  }

  return deleteTransactions(book, input.ids);
};

export const deleteTransactions = (book: Book, ids: readonly string[]) => {
  for (const id of ids) {
    getTransaction(book.db, id);
  }

  book.db
    .delete(t.transactions)
    .where(inArray(t.transactions.id, [...ids]))
    .run();

  return { deleted: [...ids] };
};

export const duplicateTransactions = (book: Book, ids: readonly string[]): Transaction[] =>
  ids.map((id) => {
    const tx = getTransaction(book.db, id);

    return getTransaction(
      book.db,
      insertTransaction(book.db, {
        date: tx.date,
        payee: tx.payee,
        notes: tx.notes,
        postings: tx.postings.map((posting) => ({
          account: posting.accountId,
          amount: posting.amount,
          memo: posting.memo,
          category: posting.categoryId,
        })),
      }),
    );
  });

const isUncategorized = (db: Db, posting: { readonly accountId: string }) =>
  account(db, posting.accountId).system === "uncategorized";

export const mergeTransactions = (
  book: Book,
  input: { readonly keep: string; readonly drop: string },
) => {
  const { db } = book;

  if (input.keep === input.drop) {
    invalid("Merge two different transactions");
  }

  const keep = getTransaction(db, input.keep);
  const drop = getTransaction(db, input.drop);

  const kept = keep.postings.find(
    (posting) =>
      isBalanceAccount(account(db, posting.accountId)) &&
      drop.postings.some(
        (each) => each.accountId === posting.accountId && each.amount === posting.amount,
      ),
  );

  if (kept === undefined) {
    return invalid("Merge transactions of one account and the same amount");
  }

  const dropped = defined(
    drop.postings.find((each) => each.accountId === kept.accountId && each.amount === kept.amount),
  );

  const counter = keep.postings.filter((posting) => posting.id !== kept.id);
  const takesCounter = counter.every((posting) => isUncategorized(db, posting));

  const lost = drop.postings.some(
    (posting) =>
      posting.reconciled && (posting.id === dropped.id ? kept.reconciled : !takesCounter),
  );

  if (lost) {
    invalid("Merging would lose a reconciled posting: delete that transaction instead");
  }

  db.update(t.transactions)
    .set({
      payeeId: keep.payeeId ?? drop.payeeId,
      notes: keep.notes ?? drop.notes,
      importedPayee: keep.importedPayee ?? drop.importedPayee,
      scheduleId: keep.scheduleId ?? drop.scheduleId,
    })
    .where(eq(t.transactions.id, keep.id))
    .run();

  for (const posting of drop.postings) {
    const shared = posting.id === dropped.id;

    const match = shared
      ? kept
      : keep.postings.find((each) => each.accountId === posting.accountId);

    if (match !== undefined && (posting.cleared || posting.reconciled)) {
      db.update(t.postings)
        .set({
          cleared: match.cleared || posting.cleared,
          reconciled: match.reconciled || (shared && posting.reconciled),
        })
        .where(eq(t.postings.id, match.id))
        .run();
    }
  }

  if (takesCounter) {
    db.delete(t.postings)
      .where(
        inArray(
          t.postings.id,
          counter.map((posting) => posting.id),
        ),
      )
      .run();
    const taken = drop.postings.filter((posting) => posting.id !== dropped.id);
    const ids = (postings: typeof taken) => postings.map((posting) => posting.id);
    db.update(t.postings)
      .set({ transactionId: keep.id })
      .where(inArray(t.postings.id, ids(taken)))
      .run();

    const cleared = new Set(
      counter.filter((posting) => posting.cleared).map((posting) => posting.accountId),
    );

    db.update(t.postings)
      .set({ cleared: true })
      .where(inArray(t.postings.id, ids(taken.filter((posting) => cleared.has(posting.accountId)))))
      .run();
  }

  db.delete(t.transactions).where(eq(t.transactions.id, drop.id)).run();

  if (kept.importedId === null && dropped.importedId !== null) {
    db.update(t.postings)
      .set({ importedId: dropped.importedId })
      .where(eq(t.postings.id, kept.id))
      .run();
  }

  return getTransaction(db, keep.id);
};

export const makeTransfer = (
  book: Book,
  input: { readonly from: string; readonly to: string },
): Transaction => {
  const { db } = book;

  if (input.from === input.to) {
    invalid("Make a transfer of two different transactions");
  }

  const leg = (id: string) => {
    const tx = getTransaction(db, id);

    const [own, counter, ...rest] = tx.postings.toSorted(
      (a, b) =>
        Number(isBalanceAccount(account(db, b.accountId))) -
        Number(isBalanceAccount(account(db, a.accountId))),
    );

    if (
      own === undefined ||
      counter === undefined ||
      rest.length > 0 ||
      !isBalanceAccount(account(db, own.accountId)) ||
      isBalanceAccount(account(db, counter.accountId))
    ) {
      return invalid("A transfer needs two plain transactions, neither a split nor a transfer");
    }

    return { tx, own, counter };
  };

  const from = leg(input.from);
  const to = leg(input.to);

  if (from.own.accountId === to.own.accountId) {
    invalid("A transfer needs transactions in two different accounts");
  }

  if (from.own.amount + to.own.amount !== 0) {
    invalid("A transfer needs two transactions whose amounts cancel");
  }

  const fromRow = account(db, from.own.accountId);
  const toRow = account(db, to.own.accountId);

  const named = ({ counter }: typeof from) =>
    account(db, counter.accountId).system === null ? counter.accountId : null;

  const crossesBudget = fromRow.onBudget !== toRow.onBudget;
  const unbudgeted = fromRow.onBudget ? to : from;
  const offBudgetSide = crossesBudget ? unbudgeted : null;
  const budgetSide = offBudgetSide === to ? from : to;
  const category = offBudgetSide === null ? null : named(budgetSide);

  db.delete(t.postings)
    .where(inArray(t.postings.id, [from.counter.id, to.counter.id]))
    .run();
  db.update(t.postings)
    .set({ transactionId: from.tx.id, sortOrder: 1 })
    .where(eq(t.postings.id, to.own.id))
    .run();

  if (offBudgetSide !== null) {
    db.update(t.postings)
      .set({ categoryId: category })
      .where(eq(t.postings.id, offBudgetSide.own.id))
      .run();
  }

  db.update(t.transactions)
    .set({
      payeeId: from.tx.payeeId ?? to.tx.payeeId,
      notes: from.tx.notes ?? to.tx.notes,
      importedPayee: from.tx.importedPayee ?? to.tx.importedPayee,
    })
    .where(eq(t.transactions.id, from.tx.id))
    .run();
  db.delete(t.transactions).where(eq(t.transactions.id, to.tx.id)).run();

  return getTransaction(db, from.tx.id);
};
