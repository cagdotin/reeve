import { Schema } from "effect";
import type { PostingInput, SplitInput, Transaction } from "@reeve/contract";
import {
  dayToInt,
  FULL_YEAR_NEEDED,
  hasFullYear,
  intToDay,
  isBalanced,
} from "@reeve/contract/rules";
import { InvalidRequest, NotFound } from "@reeve/contract";
import { and, asc, eq, inArray } from "drizzle-orm";
import { invalid, newId, notFound, systemAccount } from "../book.ts";
import type { Book } from "../book.ts";
import type { Db } from "../db/open.ts";
import * as t from "../db/schema.ts";
import { learnCategories } from "../rules/learn.ts";
import { rulesToRun, runRules } from "../rules/run.ts";
import type { EntryContext, RulesToRun } from "../rules/run.ts";
import { payeeIdFor } from "./payees.ts";
import { defined } from "../defined.ts";
import { nowMillis } from "../clock.ts";
import type { BookInput } from "../handler.ts";
import { changeRow } from "../db/change.ts";
import { accountRow, balanceAccount, isBalance, isCategory } from "./account-row.ts";
import type { AccountRow } from "./account-row.ts";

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

type EntryBasics = "date" | "account" | "amount";

type EntryGiven = Pick<EntryDraft, EntryBasics> & {
  readonly [Field in Exclude<keyof EntryDraft, EntryBasics>]?: EntryDraft[Field] | undefined;
};

export const entryOf = (given: EntryGiven): EntryDraft => ({
  date: given.date,
  account: given.account,
  amount: given.amount,
  payee: given.payee ?? null,
  category: given.category ?? null,
  transferAccount: given.transferAccount ?? null,
  splits: given.splits ?? null,
  notes: given.notes ?? null,
  cleared: given.cleared ?? false,
  importedPayee: given.importedPayee ?? null,
  importedId: given.importedId ?? null,
  scheduleId: given.scheduleId ?? null,
});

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

const checkNamedCategory = (db: Db, { category }: PostingInput): boolean => {
  if (category === undefined || category === null) {
    return false;
  }
  const named = accountRow(db, category);
  if (!isCategory(named)) {
    invalid(`${named.name} is not a category`);
  }
  return true;
};

const checkPostings = (db: Db, postings: readonly PostingInput[]) => {
  if (postings.length < 2) {
    invalid("A transaction needs at least two postings");
  }
  if (!isBalanced(postings.map((posting) => posting.amount))) {
    invalid("The postings of a transaction must sum to zero");
  }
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

const storedDay = (day: string) =>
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
    const to = accountRow(db, line.transferAccount);
    if (!isBalance(to)) {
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
    const category = accountRow(db, line.category);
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
  const own = balanceAccount(db, draft.account);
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

const postingsOf = (db: Db, id: string): PostingRow[] =>
  db
    .select()
    .from(t.postings)
    .where(eq(t.postings.transactionId, id))
    .orderBy(asc(t.postings.sortOrder))
    .all();

export const getTransaction = (db: Db, id: string): Transaction => {
  const row =
    db
      .select({ tx: t.transactions, payee: t.payees.name })
      .from(t.transactions)
      .leftJoin(t.payees, eq(t.payees.id, t.transactions.payeeId))
      .where(eq(t.transactions.id, id))
      .get() ?? notFound("transaction", id);

  return {
    id: row.tx.id,
    date: intToDay(row.tx.date),
    payeeId: row.tx.payeeId,
    payee: row.payee,
    notes: row.tx.notes,
    scheduleId: row.tx.scheduleId,
    importedPayee: row.tx.importedPayee,
    postings: postingsOf(db, id).map((posting) => ({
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

const CHECKED_ONLY = "uncategorized";

const isRefusal = Schema.is(Schema.Union([InvalidRequest, NotFound]));

export const moneyLeftUndone = (
  db: Db,
  entry: EntryDraft,
  ruled: EntryDraft,
  existing?: string,
): EntryDraft => {
  try {
    const postings =
      existing === undefined
        ? entryPostings(db, ruled, undefined, () => CHECKED_ONLY)
        : entryPostings(db, ruled, heldAccounts(db, existing));
    for (const posting of postings) {
      checkNamedCategory(db, posting);
    }
    if (existing !== undefined) {
      continuedPostings(postingsOf(db, existing), postings);
    }
    return ruled;
  } catch (error) {
    if (!isRefusal(error)) {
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
    rules = rulesToRun(db),
  }: {
    readonly keepCategory?: boolean;
    readonly context?: EntryContext;
    readonly rules?: RulesToRun;
  } = {},
): string | null => {
  const result = runRules(db, entry, context, { rules });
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
  input: BookInput<"create_transaction">,
): Transaction => {
  const id = addEntry(book.db, entryOf(input), { keepCategory: true });
  if (id === null) {
    return invalid("A rule deleted the transaction");
  }
  learnCategories(book.db, [id]);
  return getTransaction(book.db, id);
};

export const createJournalEntry = (
  book: Book,
  input: BookInput<"create_journal_entry">,
): Transaction =>
  getTransaction(
    book.db,
    insertTransaction(book.db, {
      date: input.date,
      payee: input.payee ?? null,
      notes: input.notes ?? null,
      postings: input.postings,
    }),
  );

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
      .map((posting) => accountRow(db, posting.accountId))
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
    const row = accountRow(db, posting.accountId);
    if (isBalance(row)) {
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

export type TransactionChange = BookInput<"update_transaction">;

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

const updateHeader = (db: Db, { id, date, payee, notes }: TransactionChange) => {
  changeRow(db, t.transactions, id, {
    date: date === undefined ? undefined : storedDay(date),
    payeeId: payee === undefined ? undefined : payeeIdFor(db, payee),
    notes,
  });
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
      accountRow(db, posting.account);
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
      changeRow(
        db,
        t.postings,
        defined(current.postings.find((p) => p.accountId === change.account)).id,
        { cleared: next.cleared },
      );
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
    const row = accountRow(db, line.account);
    return isBalance(row) && row.onBudget;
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
  input: BookInput<"update_transactions">,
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

export const deleteConfirmed = (book: Book, input: BookInput<"delete_transactions">) => {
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
  accountRow(db, posting.accountId).system === "uncategorized";

const keepImportedRows = (db: Db, from: string, to: string) =>
  db
    .update(t.importedRows)
    .set({ transactionId: to })
    .where(eq(t.importedRows.transactionId, from))
    .run();

export const mergeTransactions = (book: Book, input: BookInput<"merge_transactions">) => {
  const { db } = book;
  if (input.keep === input.drop) {
    invalid("Merge two different transactions");
  }
  const keep = getTransaction(db, input.keep);
  const drop = getTransaction(db, input.drop);
  const kept = keep.postings.find(
    (posting) =>
      isBalance(accountRow(db, posting.accountId)) &&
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
  changeRow(db, t.transactions, keep.id, {
    payeeId: keep.payeeId ?? drop.payeeId,
    notes: keep.notes ?? drop.notes,
    importedPayee: keep.importedPayee ?? drop.importedPayee,
    scheduleId: keep.scheduleId ?? drop.scheduleId,
  });

  for (const posting of drop.postings) {
    const shared = posting.id === dropped.id;
    const match = shared
      ? kept
      : keep.postings.find((each) => each.accountId === posting.accountId);
    if (match !== undefined && (posting.cleared || posting.reconciled)) {
      changeRow(db, t.postings, match.id, {
        cleared: match.cleared || posting.cleared,
        reconciled: match.reconciled || (shared && posting.reconciled),
      });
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
  keepImportedRows(db, drop.id, keep.id);
  db.delete(t.transactions).where(eq(t.transactions.id, drop.id)).run();
  if (kept.importedId === null && dropped.importedId !== null) {
    changeRow(db, t.postings, kept.id, { importedId: dropped.importedId });
  }
  return getTransaction(db, keep.id);
};

export const makeTransfer = (book: Book, input: BookInput<"make_transfer">): Transaction => {
  const { db } = book;
  if (input.from === input.to) {
    invalid("Make a transfer of two different transactions");
  }
  const leg = (id: string) => {
    const tx = getTransaction(db, id);
    const [own, counter, ...rest] = tx.postings.toSorted(
      (a, b) =>
        Number(isBalance(accountRow(db, b.accountId))) -
        Number(isBalance(accountRow(db, a.accountId))),
    );

    if (
      own === undefined ||
      counter === undefined ||
      rest.length > 0 ||
      !isBalance(accountRow(db, own.accountId)) ||
      isBalance(accountRow(db, counter.accountId))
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
  const fromRow = accountRow(db, from.own.accountId);
  const toRow = accountRow(db, to.own.accountId);
  const named = ({ counter }: typeof from) =>
    accountRow(db, counter.accountId).system === null ? counter.accountId : null;
  const crossesBudget = fromRow.onBudget !== toRow.onBudget;
  const unbudgeted = fromRow.onBudget ? to : from;
  const offBudgetSide = crossesBudget ? unbudgeted : null;
  const budgetSide = offBudgetSide === to ? from : to;
  const category = offBudgetSide === null ? null : named(budgetSide);
  db.delete(t.postings)
    .where(inArray(t.postings.id, [from.counter.id, to.counter.id]))
    .run();
  changeRow(db, t.postings, to.own.id, { transactionId: from.tx.id, sortOrder: 1 });

  if (offBudgetSide !== null) {
    changeRow(db, t.postings, offBudgetSide.own.id, { categoryId: category });
  }

  changeRow(db, t.transactions, from.tx.id, {
    payeeId: from.tx.payeeId ?? to.tx.payeeId,
    notes: from.tx.notes ?? to.tx.notes,
    importedPayee: from.tx.importedPayee ?? to.tx.importedPayee,
  });
  keepImportedRows(db, to.tx.id, from.tx.id);
  db.delete(t.transactions).where(eq(t.transactions.id, to.tx.id)).run();
  return getTransaction(db, from.tx.id);
};
