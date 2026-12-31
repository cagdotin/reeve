import type { Db } from "../db/open.ts";
import * as t from "../db/schema.ts";
import type { EntryDraft } from "../ledger/transactions.ts";
import type { Action } from "./action.ts";
import { execActions, rankRules } from "./rule.ts";
import type { Rule } from "./rule.ts";
import type { EntryTransaction } from "./value.ts";
import { keptCounterparty } from "./query.ts";
import { setFormulaPreferences } from "./formula.ts";
import type { FormulaPreferences } from "./formula.ts";
import { loadRules } from "./store.ts";
import {
  actionsReferenceBalance,
  fromRuleTransaction,
  prefetchBalanceOf,
  runningBalance,
  settle,
  toRuleTransaction,
  bookFormulaPreferences,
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

export interface RulesToRun {
  readonly ranked: readonly Rule[];
  readonly actions: readonly Action[];
  readonly ruleOfSchedule: ReadonlyMap<string, string>;
  readonly scheduleRules: ReadonlySet<string>;
  readonly preferences: FormulaPreferences;
}

export const rulesToRun = (
  db: Db,
  rules: readonly Rule[] = loadRules(db).map((each) => each.rule),
): RulesToRun => {
  const ranked = rankRules(rules);
  const schedules = db
    .select({ id: t.schedules.id, ruleId: t.schedules.ruleId })
    .from(t.schedules)
    .all();
  return {
    ranked,
    actions: ranked.flatMap((rule) => rule.actions),
    ruleOfSchedule: new Map(schedules.map(({ id, ruleId }) => [id, ruleId])),
    scheduleRules: new Set(schedules.map(({ ruleId }) => ruleId)),
    preferences: bookFormulaPreferences(db),
  };
};

interface RunOptions {
  readonly rules?: RulesToRun;
  readonly onRan?: (rule: Rule, before: EntryTransaction, after: EntryTransaction) => void;
}

const runRulesOn = (
  db: Db,
  trans: EntryTransaction,
  { ranked, actions: everyAction, ruleOfSchedule, scheduleRules }: RulesToRun,
  onRan: RunOptions["onRan"],
): EntryTransaction => {
  const ownRule =
    trans.schedule === undefined || trans.schedule === null
      ? undefined
      : ruleOfSchedule.get(trans.schedule);
  let current: EntryTransaction = {
    ...trans,
    _balanceOfPrefetched: prefetchBalanceOf(db, trans, everyAction),
  };

  const runsOn = (rule: Rule, on: EntryTransaction): boolean => {
    const { id } = rule;
    if (id !== undefined && ownRule !== undefined) {
      if (id === ownRule) {
        return true;
      }
      if (scheduleRules.has(id)) {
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
      settle(db, current, before);
      onRan?.(rule, before, current);
    }
  }
  return current;
};

export const runRules = (
  db: Db,
  entry: EntryDraft,
  context: EntryContext = {},
  { rules = rulesToRun(db), onRan }: RunOptions = {},
): EntryDraft | null => {
  if (rules.ranked.length === 0) {
    return entry;
  }
  setFormulaPreferences(rules.preferences);
  const original = toRuleTransaction(db, entry, context);
  return fromRuleTransaction(db, entry, runRulesOn(db, original, rules, onRan), original);
};

export const applyActions = (
  db: Db,
  entry: EntryDraft,
  actions: readonly Action[],
  context: EntryContext = {},
  preferences: FormulaPreferences = bookFormulaPreferences(db),
): EntryDraft | null => {
  setFormulaPreferences(preferences);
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
