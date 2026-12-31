import type { Db } from "../db/open.ts";
import * as t from "../db/schema.ts";
import type { EntryDraft } from "../ledger/transactions.ts";
import type { Action } from "./action.ts";
import { execActions, rankRules } from "./rule.ts";
import type { Rule } from "./rule.ts";
import type { EntryTransaction } from "./value.ts";
import { keptCounterparty } from "./query.ts";
import { loadRules } from "./store.ts";
import {
  actionsReferenceBalance,
  fromRuleTransaction,
  prefetchBalanceOf,
  runningBalance,
  settle,
  toRuleTransaction,
  useBookFormulaPreferences,
} from "./transaction.ts";

export interface EntryContext {
  readonly id?: string;
  readonly reconciled?: boolean;
  readonly counterpartyAccount?: string | null;
}

export const contextOf = (
  db: Db,
  id: string,
  { account, importedId }: EntryDraft,
  reconciled: boolean,
): EntryContext => ({
  id,
  reconciled,
  counterpartyAccount: keptCounterparty(db, account, importedId),
});

const ruled = (rule: Rule, trans: EntryTransaction): EntryTransaction => ({
  ...trans,
  ...rule.execActions(trans),
});

const scheduleRuleIds = (db: Db) =>
  db.select({ id: t.schedules.id, ruleId: t.schedules.ruleId }).from(t.schedules).all();

interface RunOptions {
  readonly rules?: readonly Rule[];
  readonly onRan?: (rule: Rule, before: EntryTransaction, after: EntryTransaction) => void;
}

const runRulesOn = (
  db: Db,
  trans: EntryTransaction,
  rules: readonly Rule[],
  onRan: RunOptions["onRan"],
): EntryTransaction => {
  const ranked = rankRules(rules);
  const schedules = scheduleRuleIds(db);
  const ownRule =
    trans.schedule === undefined || trans.schedule === null
      ? undefined
      : schedules.find((schedule) => schedule.id === trans.schedule)?.ruleId;
  const otherScheduleRules = new Set(
    schedules.map((schedule) => schedule.ruleId).filter((id) => id !== ownRule),
  );
  let current: EntryTransaction = {
    ...trans,
    _balanceOfPrefetched: prefetchBalanceOf(
      db,
      trans,
      ranked.flatMap((rule) => rule.actions),
    ),
  };

  const runsOn = (rule: Rule, on: EntryTransaction): boolean => {
    const { id } = rule;
    if (id !== undefined && ownRule !== undefined) {
      if (id === ownRule) {
        return true;
      }
      if (otherScheduleRules.has(id)) {
        return false;
      }
    }
    return rule.evalConditions(on);
  };
  let hasBalance = false;
  const ensureBalance = (actions: readonly Action[]) => {
    if (hasBalance || current.account === "" || !actionsReferenceBalance(actions)) {
      return;
    }
    current.balance = runningBalance(db, current.account, current.date, current.id ?? null);
    hasBalance = true;
  };

  for (const rule of ranked) {
    if (runsOn(rule, current)) {
      const before = current;
      ensureBalance(rule.actions);
      current = ruled(rule, current);
      settle(db, current);
      onRan?.(rule, before, current);
    } else {
      settle(db, current);
    }
  }
  return current;
};

export const runRules = (
  db: Db,
  entry: EntryDraft,
  context: EntryContext = {},
  { rules = loadRules(db).map((each) => each.rule), onRan }: RunOptions = {},
): EntryDraft | null => {
  if (rules.length === 0) {
    return entry;
  }
  useBookFormulaPreferences(db);
  const original = toRuleTransaction(db, entry, context);
  return fromRuleTransaction(db, entry, runRulesOn(db, original, rules, onRan), original);
};

export const applyActions = (
  db: Db,
  entry: EntryDraft,
  actions: readonly Action[],
  context: EntryContext = {},
): EntryDraft | null => {
  useBookFormulaPreferences(db);
  const original = toRuleTransaction(db, entry, context);
  const trans: EntryTransaction = {
    ...original,
    _balanceOfPrefetched: prefetchBalanceOf(db, original, actions),
  };
  if (actionsReferenceBalance(actions)) {
    trans.balance = runningBalance(db, entry.account, entry.date, context.id ?? null);
  }
  const result: EntryTransaction = { ...trans, ...execActions(actions, trans) };
  settle(db, result);
  return fromRuleTransaction(db, entry, result, original);
};
