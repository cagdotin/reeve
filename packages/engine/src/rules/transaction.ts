import { Predicate } from "effect";
import type { SplitInput } from "@reeve/contract";
import { dayToInt } from "@reeve/contract/rules";
import { eq, sql } from "drizzle-orm";
import { readSettings } from "../book.ts";
import type { Db } from "../db/open.ts";
import * as t from "../db/schema.ts";
import type { EntryDraft } from "../ledger/transactions.ts";
import { payeeNamed } from "../ledger/payees.ts";
import { blankToNull } from "../ledger/text.ts";
import type { Action } from "./action.ts";
import { extractBalanceOfLiterals, formulaPreferencesFor } from "./formula.ts";
import type { FormulaPreferences } from "./formula.ts";
import type { EntryTransaction, RuleTransaction, RuleValue } from "./value.ts";
import type { EntryContext } from "./run.ts";
import { findAccount, isBalance, nameOf } from "../ledger/account-row.ts";

const NEW_PAYEE = "new:";

export const bookFormulaPreferences = (db: Db): FormulaPreferences => {
  const settings = readSettings(db);
  return formulaPreferencesFor(settings.currency, settings.numberFormat);
};

export const runningBalance = (
  db: Db,
  account: string,
  date: string,
  transactionId: string | null,
): number => {
  const day = dayToInt(date);
  const row = db
    .select({ total: sql<number | null>`sum(${t.postings.amount})` })
    .from(t.postings)
    .innerJoin(t.transactions, eq(t.transactions.id, t.postings.transactionId))
    .where(
      transactionId === null
        ? sql`${t.postings.accountId} = ${account} AND ${t.transactions.date} <= ${day}`
        : sql`${t.postings.accountId} = ${account} AND ${t.transactions.id} <> ${transactionId}
            AND (${t.transactions.date} < ${day} OR (${t.transactions.date} = ${day}
              AND (${t.transactions.createdAt}, ${t.transactions}.rowid)
                < (SELECT created_at, rowid FROM transactions WHERE id = ${transactionId})))`,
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
        findAccount(db, literal) ??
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
  const row = findAccount(db, id);
  return row === undefined ? undefined : { name: row.name, group: row.groupId };
};

const accountInfo = (db: Db, id: string | null) => {
  const row = findAccount(db, id);
  return row === undefined
    ? undefined
    : { name: row.name, budget: { offbudget: row.onBudget ? 0 : 1 } };
};

const payeeName = (db: Db, payee: string | null) =>
  payee?.startsWith(NEW_PAYEE) === true
    ? payee.slice(NEW_PAYEE.length)
    : nameOf(db, t.payees, payee);

const groupName = (db: Db, id: string | null) => nameOf(db, t.categoryGroups, id);

const enrich = (db: Db, trans: EntryTransaction) => {
  const account = accountInfo(db, trans.account);
  if (account !== undefined) {
    trans._account = account.budget;
    trans._account_name = account.name;
  }
  const category = categoryInfo(db, trans.category ?? null);
  if (category !== undefined) {
    trans._category_name = category.name;
    trans.category_group = category.group;
  }
  trans._names = {
    payee: trans.payee_name ?? null,
    account: account?.name ?? null,
    category: category?.name ?? null,
    category_group: groupName(db, category?.group ?? null),
  };
};

export const toRuleTransaction = (
  db: Db,
  entry: EntryDraft,
  extra: EntryContext = {},
): EntryTransaction => {
  const name = blankToNull(entry.payee);
  const found = payeeNamed(db, name);
  const payee = found ?? (name === null ? null : `${NEW_PAYEE}${name}`);
  const trans: EntryTransaction = {
    date: entry.date,
    account: entry.account,
    amount: entry.amount,
    payee,
    payee_name: found === null ? name : nameOf(db, t.payees, found),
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

const nameAgain = (db: Db, trans: RuleTransaction, before: RuleTransaction) => {
  const names = { ...trans._names };
  if (trans.payee !== before.payee) {
    names.payee = payeeName(db, trans.payee ?? null);
    trans.payee_name = names.payee;
  }
  if (trans.account !== before.account) {
    const account = accountInfo(db, trans.account ?? null);
    names.account = account?.name ?? null;
    if (account !== undefined) {
      trans._account = account.budget;
    }
  }
  if (trans.category !== before.category) {
    names.category = categoryInfo(db, trans.category ?? null)?.name ?? null;
    names.category_group = groupName(db, trans.category_group ?? null);
  }
  trans._names = names;
};

export const settle = (db: Db, trans: RuleTransaction, before: RuleTransaction = trans) => {
  if (trans.payee === "new") {
    const name = Predicate.isString(trans.payee_name) ? blankToNull(trans.payee_name) : null;
    trans.payee = name === null ? null : (payeeNamed(db, name) ?? `${NEW_PAYEE}${name}`);
  }
  const category = categoryInfo(db, trans.category ?? null);
  if (category === undefined) {
    delete trans.category_group;
  } else {
    trans.category_group = category.group;
  }
  nameAgain(db, trans, before);
};

const existingCategory = (db: Db, id: string | null): string | null =>
  findAccount(db, id) === undefined ? null : id;

const transferTakesNoCategory = (db: Db, entry: EntryDraft): boolean => {
  const from = findAccount(db, entry.account);
  const to = findAccount(db, entry.transferAccount);
  return from !== undefined && to !== undefined && !(from.onBudget && !to.onBudget);
};

const ruledTransfer = (db: Db, entry: EntryDraft, id: RuleValue): string | null => {
  const to = findAccount(db, Predicate.isString(id) ? id : null);
  return isBalance(to) && to.id !== entry.account ? to.id : null;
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
  return unchanged ? entry.payee : nameOf(db, t.payees, payeeId ?? null);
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
