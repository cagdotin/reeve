import { Predicate, Schema } from "effect";
import type { RuleOverview } from "@reeve/contract/catalog";
import { accountLimits, addMonths, intToDay, monthOf } from "@reeve/contract/rules";
import { sql } from "drizzle-orm";
import type { Book } from "../book.ts";
import type { Db } from "../db/open.ts";
import * as t from "../db/schema.ts";
import { accountsInScope, hasScope } from "../ledger/account-scope.ts";
import type { AccountScope } from "../ledger/account-scope.ts";
import { daysBetween, ruleDisagrees } from "../ledger/payee-insights.ts";
import type { Condition } from "./condition.ts";
import { currentDay, subDays } from "./dates.ts";
import { registerTransactions, rowMatches } from "./query.ts";
import { rankRules } from "./rule.ts";
import { categorySetBy, loadRules, namedValues, entityOf } from "./store.ts";
import type { StoredAction, StoredCondition, StoredRule } from "./types.ts";
import { idsIn, isList, ruleValueOf } from "./value.ts";
import type { RuleTransaction, RuleValue } from "./value.ts";
import { defined } from "../defined.ts";

const TREND_MONTHS = 12;

const LISTED_SUGGESTIONS = 50;

const REPEAT = 3;

const UNCATEGORIZED_REPEAT = 2;

type Entry = ReturnType<typeof registerTransactions>[number];

const INDEXED = ["payee", "account", "category", "category_group"] as const;

type EntryIndex = ReadonlyMap<string, Map<string, number[]>>;

const indexEntries = (entries: readonly Entry[]): EntryIndex => {
  const index = new Map(INDEXED.map((field) => [field, new Map<string, number[]>()]));

  for (const [order, entry] of entries.entries()) {
    for (const row of entry.rows) {
      for (const field of INDEXED) {
        const value = row[field];

        if (!Predicate.isString(value)) {
          continue;
        }

        const key = value.toLowerCase();
        const orders = defined(index.get(field)).get(key);

        if (orders === undefined) {
          defined(index.get(field)).set(key, [order]);
        } else if (orders.at(-1) !== order) {
          orders.push(order);
        }
      }
    }
  }

  return index;
};

const ascending = (orders: Iterable<number>) => [...new Set(orders)].toSorted((a, b) => a - b);

const valuesNamedBy = ({ op, value }: Condition): readonly string[] | undefined => {
  if (op !== "is" && op !== "oneOf") {
    return undefined;
  }

  const values = op === "oneOf" && isList(value) ? value : [value];

  return values.every((each) => Predicate.isString(each)) ? values : undefined;
};

const rowsNamedBy = (condition: Condition, index: EntryIndex): readonly number[] | undefined => {
  const byValue = index.get(condition.field);
  const values = valuesNamedBy(condition);

  if (byValue === undefined || values === undefined) {
    return undefined;
  }

  const lists = values.map((value) => byValue.get(value) ?? []);

  return lists.length === 1 ? lists[0] : ascending(lists.flat());
};

const candidatesOf = (
  conditions: readonly Condition[],
  conditionsOp: "and" | "or",
  index: EntryIndex,
): readonly number[] | undefined => {
  const lists = conditions.map((condition) => rowsNamedBy(condition, index));
  const known = lists.filter((list) => list !== undefined);

  if (conditionsOp === "or") {
    return known.length === lists.length ? ascending(known.flat()) : undefined;
  }

  let [least] = known;

  for (const list of known) {
    if (least === undefined || list.length < least.length) {
      least = list;
    }
  }

  return least;
};

const cheapestFirst = (conditions: readonly Condition[]) =>
  conditions.toSorted((a, b) => Number(a.field === "date") - Number(b.field === "date"));

const TEXT_FIELDS = new Set(["imported_payee", "counterparty_account", "payee_name", "notes"]);

const canonical = (item: StoredAction | StoredCondition) =>
  JSON.stringify(Object.entries(item).toSorted(([a], [b]) => a.localeCompare(b)));

const normalValue = (field: string, value: RuleValue): RuleValue => {
  const each = (one: RuleValue) =>
    TEXT_FIELDS.has(field) && Predicate.isString(one) ? one.toLowerCase() : one;

  return isList(value) ? value.map((one) => String(each(one))).toSorted() : each(value);
};

const conditionsKey = (rule: StoredRule) => {
  const normal = rule.conditions.map((each) => ({
    ...each,
    value: normalValue(each.field, ruleValueOf(each)),
  }));

  return `${rule.conditions.length < 2 ? "" : rule.conditionsOp}:${normal.map(canonical).toSorted().join(",")}`;
};

const duplicatedRules = (rules: readonly StoredRule[]) => {
  const groups = Map.groupBy(
    rules,
    (rule) => `${rule.stage}|${conditionsKey(rule)}|${rule.actions.map(canonical).join(",")}`,
  );

  return new Set([...groups.values()].filter((same) => same.length > 1).flat());
};

const conflictingRules = (rules: readonly StoredRule[]) => {
  const setters = rules.filter((rule) => categorySetBy(rule.actions) !== null);
  const groups = Map.groupBy(setters, conditionsKey);

  return new Set(
    [...groups.values()]
      .filter((same) => new Set(same.map((rule) => categorySetBy(rule.actions))).size > 1)
      .flat(),
  );
};

const FIELDS_READ = new Map<string, readonly string[]>([
  ["category", ["category", "category_group"]],
  ["payee", ["payee", "payee_name"]],
  ["payee_name", ["payee", "payee_name"]],
]);

const erasesItsMatches = (rule: StoredRule) =>
  rule.actions.some((action) => {
    if (action.op === "delete-transaction") {
      return true;
    }

    if (action.op !== "set") {
      return false;
    }

    const field = String(action.field);
    const read = FIELDS_READ.get(field) ?? [field];

    return rule.conditions.some((condition) => read.includes(condition.field));
  });

type Stale = RuleOverview["rules"][number]["problems"]["stale"][number];

const staleField = Schema.is(Schema.Literals(["account", "category", "category_group", "payee"]));

const staleLookup = (db: Db) => {
  const groups = new Map(
    db
      .select()
      .from(t.categoryGroups)
      .all()
      .map((row) => [row.id, row]),
  );

  const accounts = new Map(
    db
      .select()
      .from(t.accounts)
      .all()
      .map((row) => [row.id, row]),
  );

  const payees = new Set(
    db
      .select({ id: t.payees.id })
      .from(t.payees)
      .all()
      .map((row) => row.id),
  );

  return (field: Stale["field"], id: string): Stale | null => {
    if (field === "payee") {
      return payees.has(id) ? null : { state: "deleted", field, name: null };
    }

    if (field === "category_group") {
      const group = groups.get(id);

      if (group === undefined) {
        return { state: "deleted", field, name: null };
      }

      return group.hidden ? { state: "hidden", field, name: group.name } : null;
    }

    const account = accounts.get(id);

    if (account === undefined) {
      return { state: "deleted", field, name: null };
    }

    if (field === "account") {
      return account.closed ? { state: "closed", field, name: account.name } : null;
    }

    const hidden =
      account.hidden || (account.groupId !== null && groups.get(account.groupId)?.hidden === true);

    return hidden ? { state: "hidden", field, name: account.name } : null;
  };
};

const staleNames = (rule: StoredRule, lookup: ReturnType<typeof staleLookup>) => {
  const seen = new Map<string, Stale>();

  for (const each of namedValues(rule)) {
    const { field } = each;

    if (!staleField(field)) {
      continue;
    }

    for (const id of idsIn(ruleValueOf(each))) {
      const stale = lookup(field, id);

      if (stale !== null) {
        seen.set(`${field}:${id}`, stale);
      }
    }
  }

  return [...seen.values()];
};

interface TransactionFact {
  readonly id: string;
  readonly day: string;
  readonly payee: string | null;
  readonly countable: boolean;
  readonly uncategorized: boolean;
}

const transactionFacts = (db: Db): TransactionFact[] =>
  db
    .all<{
      id: string;
      date: number;
      payee: string | null;
      categorized: number | null;
      missing: number | null;
      on_budget: number | null;
    }>(
      sql`SELECT t.id, t.date, t.payee_id AS payee,
            max(a.type IN ('expense', 'income') AND a.system IS NULL) AS categorized,
            max(a.system = 'uncategorized') AS missing,
            max(a.type IN ('asset', 'liability') AND a.on_budget = 1) AS on_budget
          FROM transactions t
          JOIN postings p ON p.transaction_id = t.id
          JOIN accounts a ON a.id = p.account_id
          GROUP BY t.id`,
    )
    .map((row) => ({
      id: row.id,
      day: intToDay(row.date),
      payee: row.payee,
      countable: row.categorized === 1 || row.missing === 1,
      uncategorized: row.missing === 1 && row.on_budget === 1,
    }));

const majorityCategory = (counts: ReadonlyMap<string, number>) => {
  const total = [...counts.values()].reduce((sum, count) => sum + count, 0);
  const ranked = [...counts].toSorted((a, b) => b[1] - a[1]);
  const [top] = ranked;

  return top !== undefined && top[1] * 2 > total ? top[0] : null;
};

const suggestionsFrom = (
  db: Db,
  facts: readonly TransactionFact[],
  categorySetters: ReadonlySet<string>,
  categoriesOf: ReadonlyMap<string, readonly string[]>,
  firstMonth: string,
) => {
  const tally = new Map<
    string,
    { unmatched: number; uncategorized: number; last: string; categories: Map<string, number> }
  >();

  for (const fact of facts) {
    if (fact.payee === null || !fact.countable || monthOf(fact.day) < firstMonth) {
      continue;
    }

    const own = tally.get(fact.payee) ?? {
      unmatched: 0,
      uncategorized: 0,
      last: fact.day,
      categories: new Map<string, number>(),
    };

    tally.set(fact.payee, own);

    if (fact.day > own.last) {
      own.last = fact.day;
    }

    for (const category of categoriesOf.get(fact.id) ?? []) {
      own.categories.set(category, (own.categories.get(category) ?? 0) + 1);
    }

    if (categorySetters.has(fact.id)) {
      continue;
    }

    own.unmatched += 1;

    if (fact.uncategorized) {
      own.uncategorized += 1;
    }
  }

  const payees = new Map(
    db
      .select({ id: t.payees.id, name: t.payees.name })
      .from(t.payees)
      .all()
      .map((row) => [row.id, row.name]),
  );

  const categories = new Map(
    db
      .select({ id: t.accounts.id, name: t.accounts.name })
      .from(t.accounts)
      .all()
      .map((row) => [row.id, row.name]),
  );

  return [...tally]
    .flatMap(([id, own]) => {
      if (own.unmatched < REPEAT && own.uncategorized < UNCATEGORIZED_REPEAT) {
        return [];
      }

      const category = majorityCategory(own.categories);

      return [
        {
          id,
          name: payees.get(id) ?? "",
          unmatched: own.unmatched,
          uncategorized: own.uncategorized,
          lastTransaction: own.last,
          category,
          categoryName: category === null ? null : (categories.get(category) ?? null),
        },
      ];
    })
    .toSorted(
      (a, b) =>
        b.uncategorized - a.uncategorized ||
        b.unmatched - a.unmatched ||
        a.name.localeCompare(b.name),
    );
};

type Ranked = ReturnType<typeof rankRules>[number];

const noMonths = () => Array.from({ length: TREND_MONTHS }, () => 0);

const scopeRows = (db: Db, ids: readonly string[]): RuleTransaction[] => {
  const wanted = new Set(ids);

  return db
    .select({ id: t.accounts.id, name: t.accounts.name, onBudget: t.accounts.onBudget })
    .from(t.accounts)
    .all()
    .filter((account) => wanted.has(account.id))
    .map((account) => ({
      account: account.id,
      _account: { offbudget: account.onBudget ? 0 : 1 },
      _names: { account: account.name },
    }));
};

export const ruleActivity = (
  book: Book,
  input: AccountScope & { readonly since?: string },
): RuleOverview => {
  const { db } = book;
  const { since } = input;
  const today = currentDay();
  const previousSince = since === undefined ? null : subDays(since, daysBetween(since, today) + 1);
  const inRange = (day: string) => since === undefined || day >= since;

  const inPrevious = (day: string) =>
    previousSince !== null && since !== undefined && day >= previousSince && day < since;

  const thisMonth = monthOf(today);

  const monthNames = Array.from({ length: TREND_MONTHS }, (_, index) =>
    addMonths(thisMonth, index + 1 - TREND_MONTHS),
  );

  const monthIndex = new Map(monthNames.map((month, index) => [month, index]));
  const firstMonth = defined(monthNames[0]);

  const entries = registerTransactions(db);
  const index = indexEntries(entries);
  const everyFact = transactionFacts(db);
  const factOf = new Map(everyFact.map((fact) => [fact.id, fact]));
  const scoped = hasScope(input);
  const accounts = new Set(scoped ? accountsInScope(book, input) : []);
  const onScope = (entry: Entry) => !scoped || accounts.has(entry.match.accountId);
  const rowsOfScope = scopeRows(db, [...accounts]);
  const touched = new Set(entries.filter(onScope).map((entry) => entry.match.transactionId));
  const facts = scoped ? everyFact.filter((fact) => touched.has(fact.id)) : everyFact;
  const categoriesOf = new Map<string, string[]>();

  for (const { match, rows } of entries) {
    for (const { category } of rows) {
      if (Predicate.isString(category)) {
        const own = categoriesOf.get(match.transactionId) ?? [];
        categoriesOf.set(match.transactionId, own);

        if (!own.includes(category)) {
          own.push(category);
        }
      }
    }
  }

  const schedules = new Map(
    db
      .select({
        id: t.schedules.id,
        rule: t.schedules.ruleId,
        name: t.schedules.name,
        completed: t.schedules.completed,
      })
      .from(t.schedules)
      .all()
      .map(({ rule, ...schedule }) => [rule, schedule]),
  );

  const loaded = loadRules(db);
  const storedOf = new Map(loaded.map(({ entity, rule }) => [rule, entity]));
  const ranked = rankRules(loaded.map(({ rule }) => rule));
  const entities = ranked.map((rule) => defined(storedOf.get(rule)));
  const duplicates = duplicatedRules(entities);
  const conflicts = conflictingRules(entities);
  const lookup = staleLookup(db);

  const covered = new Set<string>();
  const coveredByCategoryRule = new Set<string>();
  const activeMonths = noMonths();
  let active = 0;
  let activeBefore = 0;

  const canAct = (rule: Ranked) => {
    const limits = accountLimits(rule);

    return (
      !scoped ||
      limits.length === 0 ||
      rowsOfScope.some((row) => rowMatches([row], limits, rule.conditionsOp))
    );
  };

  const poolOf = (rule: Ranked, conditions: readonly Condition[]): readonly Entry[] => {
    if (conditions.length === 0) {
      return [];
    }

    const candidates = candidatesOf(conditions, rule.conditionsOp, index);

    return candidates?.map((order) => defined(entries[order])) ?? entries;
  };

  const matchesOf = (rule: Ranked) => {
    const conditions = cheapestFirst(rule.conditions);
    const dayOf = new Map<string, string>();
    let recent = false;

    for (const entry of poolOf(rule, conditions)) {
      if (!rowMatches(entry.rows, conditions, rule.conditionsOp)) {
        continue;
      }

      const id = entry.match.transactionId;
      const { day } = defined(factOf.get(id));
      recent ||= monthIndex.has(monthOf(day));

      if (onScope(entry) && !dayOf.has(id)) {
        dayOf.set(id, day);
      }
    }

    return { dayOf, recent };
  };

  const monthCounts = (days: readonly string[]) => {
    const counts = noMonths();

    for (const day of days) {
      const month = monthIndex.get(monthOf(day));

      if (month !== undefined) {
        counts[month] = defined(counts[month]) + 1;
      }
    }

    return counts;
  };

  const markActive = (counts: readonly number[]) => {
    for (const [month, count] of counts.entries()) {
      if (count > 0) {
        activeMonths[month] = defined(activeMonths[month]) + 1;
      }
    }
  };

  const rules = ranked.flatMap((rule, position) => {
    if (!canAct(rule)) {
      return [];
    }

    const entity = defined(storedOf.get(rule));

    const setsCategory = entity.actions.some(
      (action) => action.op === "set" && action.field === "category",
    );

    const category = categorySetBy(entity.actions);
    const { dayOf, recent } = matchesOf(rule);
    const days = [...dayOf.values()];
    const months = monthCounts(days);
    const matches = days.filter(inRange).length;

    for (const id of dayOf.keys()) {
      covered.add(id);

      if (setsCategory) {
        coveredByCategoryRule.add(id);
      }
    }

    const categorizedNewestFirst =
      category === null
        ? []
        : [...dayOf.keys()].flatMap((id) => {
            const carried = categoriesOf.get(id);

            return carried === undefined ? [] : [carried];
          });

    if (matches > 0) {
      active += 1;
    }

    if (days.some(inPrevious)) {
      activeBefore += 1;
    }

    markActive(months);

    const schedule = schedules.get(entity.id) ?? null;

    return {
      ...entityOf(entity),
      position: position + 1,
      schedule,
      everyAccount: accountLimits(rule).length === 0,
      matches,
      totalMatches: days.length,
      lastMatch: days[0] ?? null,
      months,
      categorized: categorizedNewestFirst.length,
      carryingCategory:
        category === null
          ? 0
          : categorizedNewestFirst.filter((carried) => carried.includes(category)).length,
      problems: {
        conflict: conflicts.has(entity),
        duplicate: duplicates.has(entity),
        quiet: everyFact.length > 0 && !recent && schedule === null && !erasesItsMatches(entity),
        disagrees: category !== null && ruleDisagrees(categorizedNewestFirst, new Set([category])),
        stale: staleNames(entity, lookup),
      },
    };
  });

  const countable = facts.filter((fact) => fact.countable);

  const totalsOf = (isIn: (day: string) => boolean) => {
    const within = countable.filter((fact) => isIn(fact.day));

    return {
      transactions: within.length,
      covered: within.filter((fact) => covered.has(fact.id)).length,
      uncategorized: within.filter((fact) => fact.uncategorized).length,
    };
  };

  const months = monthNames.map((month, position) => ({
    month,
    active: defined(activeMonths[position]),
    ...totalsOf((day) => monthOf(day) === month),
  }));

  const suggestions = suggestionsFrom(db, facts, coveredByCategoryRule, categoriesOf, firstMonth);

  return {
    rules,
    summary: {
      active,
      ...totalsOf(inRange),
      previous: previousSince === null ? null : { active: activeBefore, ...totalsOf(inPrevious) },
    },
    months,
    suggestions: suggestions.slice(0, LISTED_SUGGESTIONS),
    suggestionCount: suggestions.length,
    uncategorizedPayees: suggestions.filter((each) => each.uncategorized >= UNCATEGORIZED_REPEAT)
      .length,
  };
};
