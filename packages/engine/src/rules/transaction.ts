import { Predicate } from "effect";
import type { SplitInput } from "@reeve/contract";
import { dayToInt } from "@reeve/contract/rules";
import { eq, sql } from "drizzle-orm";
import { readSettings } from "../book.ts";
import type { Db } from "../db/open.ts";
import * as t from "../db/schema.ts";
import type { EntryDraft } from "../ledger/transactions.ts";
import type { Action } from "./action.ts";
import {
  extractBalanceOfLiterals,
  formulaPreferencesFor,
  setFormulaPreferences,
} from "./formula.ts";
import type { EntryTransaction, RuleTransaction, RuleValue } from "./value.ts";
import type { EntryContext } from "./run.ts";

const NEW_PAYEE = "new:";

const payeeByName = (db: Db, name: string | null): string | null => {
  const trimmed = name?.trim() ?? "";

  if (trimmed === "") {
    return null;
  }

  return (
    db
      .select({ id: t.payees.id })
      .from(t.payees)
      .where(sql`lower(${t.payees.name}) = lower(${trimmed})`)
      .get()?.id ?? null
  );
};

const payeeName = (db: Db, id: string | null): string | null =>
  id === null
    ? null
    : (db.select({ name: t.payees.name }).from(t.payees).where(eq(t.payees.id, id)).get()?.name ??
      null);

const accountRow = (db: Db, id: string | null) =>
  id === null ? undefined : db.select().from(t.accounts).where(eq(t.accounts.id, id)).get();

export const useBookFormulaPreferences = (db: Db) => {
  const settings = readSettings(db);
  setFormulaPreferences(formulaPreferencesFor(settings.currency, settings.numberFormat));
};

export const runningBalance = (
  db: Db,
  account: string,
  date: string,
  transactionId: string | null,
): number => {
  const day = dayToInt(date);

  const created =
    transactionId === null
      ? undefined
      : db
          .select({ createdAt: t.transactions.createdAt })
          .from(t.transactions)
          .where(eq(t.transactions.id, transactionId))
          .get()?.createdAt;

  const row = db
    .select({ total: sql<number | null>`sum(${t.postings.amount})` })
    .from(t.postings)
    .innerJoin(t.transactions, eq(t.transactions.id, t.postings.transactionId))
    .where(
      created === undefined
        ? sql`${t.postings.accountId} = ${account} AND ${t.transactions.date} <= ${day}`
        : sql`${t.postings.accountId} = ${account} AND ${t.transactions.id} <> ${transactionId} AND (${t.transactions.date} < ${day} OR (${t.transactions.date} = ${day} AND ${t.transactions.createdAt} < ${created}))`,
    )
    .get();

  return row?.total ?? 0;
};

const BALANCE_VARIABLE = /\bbalance\b/iu;

export const actionsReferenceBalance = (
  actions: readonly {
    readonly options?: { readonly template?: string; readonly formula?: string } | null | undefined;
  }[],
): boolean =>
  actions.some(({ options }) => {
    const { template, formula } = options ?? {};

    return (
      (Predicate.isString(template) && BALANCE_VARIABLE.test(template)) ||
      (Predicate.isString(formula) && BALANCE_VARIABLE.test(formula))
    );
  });

export const prefetchBalanceOf = (
  db: Db,
  trans: EntryTransaction,
  actions: readonly Action[],
): Map<string, number> => {
  const map = new Map<string, number>();

  for (const action of actions) {
    if (!Predicate.isString(action.options?.formula)) {
      continue;
    }

    for (const literal of extractBalanceOfLiterals(action.options.formula)) {
      if (map.has(literal)) {
        continue;
      }

      const account =
        accountRow(db, literal) ??
        db.select().from(t.accounts).where(eq(t.accounts.name, literal)).get();

      map.set(
        literal,
        account === undefined ? 0 : runningBalance(db, account.id, trans.date, trans.id ?? null),
      );
    }
  }

  return map;
};

const categoryInfo = (db: Db, id: string | null) => {
  const row = accountRow(db, id);

  return row === undefined ? undefined : { name: row.name, group: row.groupId };
};

const enrich = (db: Db, trans: EntryTransaction) => {
  const account = accountRow(db, trans.account);

  if (account !== undefined) {
    trans._account = { offbudget: account.onBudget ? 0 : 1 };
    trans._account_name = account.name;
  }

  const category = categoryInfo(db, trans.category ?? null);

  if (category !== undefined) {
    trans._category_name = category.name;
    trans.category_group = category.group;
  }
};

export const toRuleTransaction = (
  db: Db,
  entry: EntryDraft,
  extra: EntryContext = {},
): EntryTransaction => {
  const trimmed = entry.payee?.trim() ?? "";
  const name = trimmed === "" ? null : trimmed;
  const found = payeeByName(db, name);
  const payee = found ?? (name === null ? null : `${NEW_PAYEE}${name}`);

  const trans: EntryTransaction = {
    date: entry.date,
    account: entry.account,
    amount: entry.amount,
    payee,
    payee_name: found === null ? name : payeeName(db, found),
    imported_payee: entry.importedPayee,
    counterparty_account: extra.counterpartyAccount ?? null,
    notes: entry.notes,
    category: entry.splits === null ? entry.category : null,
    cleared: entry.cleared,
    reconciled: extra.reconciled ?? false,
    transfer: entry.transferAccount !== null,
    parent: entry.splits !== null && entry.splits.length > 0,
    schedule: entry.scheduleId,
    balance: 0,
  };

  if (extra.id !== undefined) {
    trans.id = extra.id;
  }

  enrich(db, trans);

  return trans;
};

export const settle = (db: Db, trans: RuleTransaction) => {
  if (trans.payee === "new") {
    const name = Predicate.isString(trans.payee_name) ? trans.payee_name.trim() : "";
    trans.payee = name === "" ? null : (payeeByName(db, name) ?? `${NEW_PAYEE}${name}`);
  }

  const category = categoryInfo(db, trans.category ?? null);

  if (category === undefined) {
    delete trans.category_group;
  } else {
    trans.category_group = category.group;
  }
};

const existingCategory = (db: Db, id: string | null): string | null =>
  accountRow(db, id) === undefined ? null : id;

const transferTakesNoCategory = (db: Db, entry: EntryDraft): boolean => {
  const from = accountRow(db, entry.account);
  const to = accountRow(db, entry.transferAccount);

  return from !== undefined && to !== undefined && !(from.onBudget && !to.onBudget);
};

const ruledTransfer = (db: Db, entry: EntryDraft, id: RuleValue): string | null => {
  const to = accountRow(db, Predicate.isString(id) ? id : null);

  return to !== undefined &&
    (to.type === "asset" || to.type === "liability") &&
    to.id !== entry.account
    ? to.id
    : null;
};

const splitsOf = (
  db: Db,
  trans: RuleTransaction,
  children: readonly RuleTransaction[],
): SplitInput[] => {
  const lines: SplitInput[] = children.map((child) => ({
    category: existingCategory(db, child.category ?? null),
    amount: child.amount ?? 0,
    memo: child.notes ?? null,
  }));

  const difference = trans.error?.difference ?? 0;

  return difference === 0 ? lines : [...lines, { category: null, amount: difference }];
};

const childrenOf = (trans: RuleTransaction): readonly RuleTransaction[] | null =>
  trans.is_parent === true ? (trans.subtransactions ?? null) : null;

const ruledPayee = (
  db: Db,
  entry: EntryDraft,
  payeeId: string | null | undefined,
  unchanged: boolean,
): string | null => {
  if (Predicate.isString(payeeId) && payeeId.startsWith(NEW_PAYEE)) {
    return payeeId.slice(NEW_PAYEE.length);
  }

  return unchanged ? entry.payee : payeeName(db, payeeId ?? null);
};

const ruledCategory = (
  db: Db,
  entry: EntryDraft,
  trans: RuleTransaction,
  transferTo: string | null,
): string | null => {
  if (entry.splits !== null) {
    return entry.category;
  }

  if (transferTo !== null) {
    return null;
  }

  const category = trans.category ?? null;
  const ruled = existingCategory(db, category);
  const namesNone = ruled === null && category !== null;

  return namesNone || transferTakesNoCategory(db, entry) ? entry.category : ruled;
};

export const fromRuleTransaction = (
  db: Db,
  entry: EntryDraft,
  trans: EntryTransaction,
  original: RuleTransaction,
): EntryDraft | null => {
  if (trans.tombstone === 1) {
    return null;
  }

  const children = childrenOf(trans);

  const ruled = {
    ...entry,
    date: trans.date,
    account: trans.account,
    amount: trans.amount,
    notes: trans.notes ?? null,
    cleared: Boolean(trans.cleared),
    importedPayee: trans.imported_payee ?? null,
    scheduleId: trans.schedule ?? null,
  };

  if (children !== null && entry.splits === null) {
    return {
      ...ruled,
      payee: ruledPayee(db, entry, children[0]?.payee, false),
      category: null,
      transferAccount: null,
      splits: splitsOf(db, trans, children),
    };
  }

  const payeeId = children === null ? trans.payee : children[0]?.payee;
  const transferTo = ruledTransfer(db, entry, trans.transfer_account);

  return {
    ...ruled,
    payee: ruledPayee(db, entry, payeeId, payeeId === original.payee),
    category: ruledCategory(db, entry, trans, transferTo),
    transferAccount: transferTo ?? entry.transferAccount,
  };
};
