import type { RuleEntity, StoredAction, StoredCondition, StoredRule } from "./types.ts";
import { dayToInt, intToDay } from "@reeve/contract/rules";
import { and, inArray, isNotNull, sql } from "drizzle-orm";
import type { Db } from "../db/open.ts";
import * as t from "../db/schema.ts";
import { addDays, currentDay, subDays } from "./dates.ts";
import { insertRule, loadRules, updateRule } from "./store.ts";
import type { LoadedRule } from "./store.ts";
import { idsIn, ruleValueOf } from "./value.ts";
import { defined } from "../defined.ts";

const getProbableCategory = (
  transactions: readonly { readonly category: string | null }[],
): string | null => {
  const scores = new Map<string, number>();
  for (const trans of transactions) {
    if (trans.category !== null && trans.category !== "") {
      scores.set(trans.category, (scores.get(trans.category) ?? 0) + 1);
    }
  }
  let winner: { score: number | undefined; category: string | null } | null = null;
  for (const trans of transactions) {
    const score =
      trans.category !== null && trans.category !== "" ? scores.get(trans.category) : undefined;
    if (
      winner === null ||
      (score !== undefined && (winner.score === undefined || score > winner.score))
    ) {
      winner = { score, category: trans.category };
    }
  }
  return winner !== null && winner.score !== undefined && winner.score >= 3
    ? winner.category
    : null;
};

interface RegisterLine {
  readonly transaction_id: string;
  readonly payee_id: string;
  readonly date: number;
  readonly category: string | null;
}

const learningLines = (db: Db, from: string, to: string): RegisterLine[] =>
  db.all<RegisterLine>(
    sql`SELECT t.id AS transaction_id, t.payee_id, t.date,
         CASE WHEN c.type IN ('expense', 'income') AND c.system IS NULL THEN c.id END AS category
       FROM transactions t
       JOIN payees pe ON pe.id = t.payee_id AND pe.learn_categories = 1
       JOIN postings p ON p.transaction_id = t.id
       JOIN accounts a ON a.id = p.account_id AND a.type IN ('asset', 'liability') AND a.closed = 0
       JOIN postings q ON q.transaction_id = t.id AND q.id <> p.id
       JOIN accounts c ON c.id = q.account_id
       WHERE t.date >= ${dayToInt(from)} AND t.date <= ${dayToInt(to)}
       ORDER BY t.date DESC, t.created_at DESC, t.rowid DESC, q.sort_order`,
  );

interface SingleSetter {
  readonly id: string;
  readonly condition: StoredCondition;
  readonly action: StoredAction;
}

const singleSetters = (
  rules: readonly LoadedRule[],
  stage: RuleEntity["stage"],
  field: "category" | "payee",
): SingleSetter[] =>
  rules.flatMap(({ entity }) => {
    const [condition, ...moreConditions] = entity.conditions;
    const [action, ...moreActions] = entity.actions;
    return entity.stage === stage &&
      condition !== undefined &&
      moreConditions.length === 0 &&
      action?.op === "set" &&
      action.field === field &&
      moreActions.length === 0
      ? [{ id: entity.id, condition, action }]
      : [];
  });

const updateCategoryRules = (
  db: Db,
  changed: readonly {
    readonly id: string;
    readonly payee: string | null;
    readonly date: string;
  }[],
) => {
  if (changed.length === 0) {
    return false;
  }
  const ids = new Set(changed.map((trans) => trans.id));
  let oldest = defined(changed[0]).date;
  for (const { date } of changed) {
    if (date < oldest) {
      oldest = date;
    }
  }
  const lines = learningLines(db, subDays(oldest, 180), addDays(currentDay(), 180));
  const byPayee = Map.groupBy(lines, (line) => line.payee_id);
  const categories = new Map<string, string>();
  for (const payee of new Set(changed.map((trans) => trans.payee))) {
    if (payee === null || payee === "") {
      continue;
    }
    const latest = (byPayee.get(payee) ?? []).slice(0, 5);
    if (!latest.some((line) => ids.has(line.transaction_id))) {
      continue;
    }
    const category = getProbableCategory(latest);
    if (category !== null && category !== "") {
      categories.set(payee, category);
    }
  }
  if (categories.size === 0) {
    return false;
  }
  let hasLearned = false;
  const payeeSetters = singleSetters(loadRules(db), "default", "category").filter(
    ({ condition }) => condition.field === "payee",
  );
  for (const [payee, category] of categories) {
    const setters = payeeSetters.filter(
      ({ condition }) => condition.op === "is" && condition.value === payee,
    );
    const isCovered = payeeSetters.some(
      ({ condition, action }) =>
        action.value === category &&
        condition.op === "oneOf" &&
        idsIn(ruleValueOf(condition)).includes(payee),
    );

    if (setters.length > 0) {
      for (const { id, action } of setters) {
        if (action.value !== category) {
          updateRule(db, id, { actions: [{ ...action, value: category }] });
          hasLearned = true;
        }
      }
    } else if (!isCovered) {
      insertRule(db, {
        stage: "default",
        conditionsOp: "and",
        conditions: [{ op: "is", field: "payee", value: payee }],
        actions: [{ op: "set", field: "category", value: category }],
      });
      hasLearned = true;
    }
  }
  return hasLearned;
};

export const learnCategories = (db: Db, ids: readonly string[]): boolean => {
  if (ids.length === 0) {
    return false;
  }
  const rows = db.all<{ id: string; payee: string; date: number }>(
    sql`SELECT t.id, t.payee_id AS payee, t.date FROM transactions t
       WHERE t.id IN (${sql.join(
         ids.map((id) => sql`${id}`),
         sql`, `,
       )})
         AND t.payee_id IS NOT NULL
         AND EXISTS (SELECT 1 FROM postings q JOIN accounts c ON c.id = q.account_id
           WHERE q.transaction_id = t.id AND c.type IN ('expense', 'income') AND c.system IS NULL)`,
  );

  return updateCategoryRules(
    db,
    rows.map((row) => ({ id: row.id, payee: row.payee, date: intToDay(row.date) })),
  );
};

export const updatePayeeRenameRule = (
  db: Db,
  fromNames: readonly string[],
  to: string,
): RuleEntity => {
  const existing = singleSetters(loadRules(db), "pre", "payee").find(
    ({ condition, action }) =>
      action.value === to && condition.op === "oneOf" && condition.field === "imported_payee",
  );

  if (existing === undefined) {
    return insertRule(db, {
      stage: "pre",
      conditionsOp: "and",
      conditions: [{ op: "oneOf", field: "imported_payee", value: [...fromNames] }],
      actions: [{ op: "set", field: "payee", value: to }],
    });
  }
  const { id, condition } = existing;
  const names = [
    ...new Set([...idsIn(ruleValueOf(condition)), ...fromNames.filter((name) => name !== "")]),
  ];
  return updateRule(db, id, { conditions: [{ ...condition, value: names }] });
};

export const renameFutureImports = (
  db: Db,
  to: { readonly id: string; readonly name: string },
  formerNames: readonly string[],
): RuleEntity | null => {
  const imported = db
    .selectDistinct({ name: t.transactions.importedPayee })
    .from(t.transactions)
    .where(and(inArray(t.transactions.payeeId, [to.id]), isNotNull(t.transactions.importedPayee)))
    .all()
    .map((row) => defined(row.name));
  const own = to.name.trim().toLowerCase();
  const names = new Map<string, string>();
  for (const name of [...formerNames, ...imported]) {
    const key = name.trim().toLowerCase();
    if (key !== "" && key !== own && !names.has(key)) {
      names.set(key, name.trim());
    }
  }
  return names.size === 0 ? null : updatePayeeRenameRule(db, [...names.values()], to.id);
};

export const stopLearning = (db: Db, rule: Pick<StoredRule, "conditions" | "actions">) => {
  if (!rule.actions.some((action) => action.op === "set" && action.field === "category")) {
    return;
  }
  const payees = rule.conditions
    .filter(({ field, op }) => field === "payee" && (op === "is" || op === "oneOf"))
    .flatMap((condition) => idsIn(ruleValueOf(condition)));
  if (payees.length > 0) {
    db.update(t.payees).set({ learnCategories: false }).where(inArray(t.payees.id, payees)).run();
  }
};
