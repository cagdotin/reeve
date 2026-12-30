import type { Db } from "../db/open.ts";
import * as t from "../db/schema.ts";
import type { EntryDraft } from "../ledger/transactions.ts";
import type { Action } from "./action.ts";
import { execActions, rankRules } from "./rule.ts";
import type { Rule, RuleTransaction } from "./rule.ts";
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

const scheduleRuleIds = (db: Db) =>
  db.select({ id: t.schedules.id, ruleId: t.schedules.ruleId }).from(t.schedules).all();

export const runRulesOn = (
  db: Db,
  trans: RuleTransaction,
  rules: readonly Rule[] = loadRules(db).map((each) => each.rule),
  onRan?: (rule: Rule, before: RuleTransaction, after: RuleTransaction) => void,
): RuleTransaction => {
  const ranked = rankRules(rules);
  const schedules = scheduleRuleIds(db);

  const ownRule =
    trans.schedule === undefined || trans.schedule === null
      ? undefined
      : schedules.find((schedule) => schedule.id === trans.schedule)?.ruleId;

  const otherScheduleRules = new Set(
    schedules.map((schedule) => schedule.ruleId).filter((id) => id !== ownRule),
  );

  let current: RuleTransaction = {
    ...trans,
    _balanceOfPrefetched: prefetchBalanceOf(
      db,
      trans,
      ranked.flatMap((rule) => rule.actions),
    ),
  };

  let hasBalance = false;

  const ensureBalance = (actions: readonly Action[]) => {
    if (hasBalance || !current.account || !actionsReferenceBalance(actions)) {
      return;
    }

    current.balance = runningBalance(db, current.account, current.date, current.id ?? null);
    hasBalance = true;
  };

  for (const rule of ranked) {
    const id = rule.getId();

    const runs =
      id !== undefined && id === ownRule
        ? true
        : id !== undefined && otherScheduleRules.has(id) && ownRule !== undefined
          ? false
          : rule.evalConditions(current);

    if (runs) {
      const before = current;
      ensureBalance(rule.actions);
      current = { ...current, ...rule.execActions(current) };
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
): EntryDraft | null => {
  const rules = loadRules(db).map((each) => each.rule);

  if (rules.length === 0) {
    return entry;
  }

  useBookFormulaPreferences(db);
  const original = toRuleTransaction(db, entry, context);

  return fromRuleTransaction(db, entry, runRulesOn(db, original, rules), original);
};

export const applyActions = (
  db: Db,
  entry: EntryDraft,
  actions: readonly Action[],
  context: EntryContext = {},
): EntryDraft | null => {
  useBookFormulaPreferences(db);
  const original = toRuleTransaction(db, entry, context);

  const trans: RuleTransaction = {
    ...original,
    _balanceOfPrefetched: prefetchBalanceOf(db, original, actions),
  };

  if (actionsReferenceBalance(actions)) {
    trans.balance = runningBalance(db, entry.account, entry.date, context.id ?? null);
  }

  const result = execActions([...actions], trans);
  settle(db, result);

  return fromRuleTransaction(db, entry, result, original);
};
