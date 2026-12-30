import type {
  Rule,
  RuleActivity,
  RuleCondition,
  RuleOverview,
  RuleStage,
} from "@reeve/contract/catalog";
import { ruleCategory } from "@reeve/contract/rules";
import { Match, Schema } from "effect";
import { chosen } from "#components/facet-values";
import type { FacetGroup, FacetOption, FacetValue } from "#components/facet-values";
import type { Sort } from "#components/insights";
import type { RuleChoices } from "./choices.ts";
import { fieldLabel, isList, isText, ruleValue, STAGES } from "./model.ts";
import type { Names, RuleValue } from "./model.ts";
import { actionClause, clauseText, conditionClause } from "./sentence.ts";

export const DEFAULT_MONTHS = 3;

type Format = (amount: number) => string;

const SPECIAL_SETS: ReadonlyMap<string, string> = new Map([
  ["notes", "Notes"],
  ["split", "Splits"],
  ["delete", "Deletes it"],
]);

const setLabel = (set: string) => SPECIAL_SETS.get(set) ?? fieldLabel(set);

const setsOf = (rule: Rule): ReadonlySet<string> =>
  new Set(
    rule.actions.flatMap((action) =>
      Match.value(action).pipe(
        Match.discriminatorsExhaustive("op")({
          set: ({ field, splitIndex = 0 }): readonly string[] =>
            splitIndex === 0 ? [field] : ["split"],
          "set-split-amount": () => ["split"],
          "link-schedule": () => [],
          "prepend-notes": () => ["notes"],
          "append-notes": () => ["notes"],
          "delete-transaction": () => ["delete"],
        }),
      ),
    ),
  );

type NamedField = "account" | "category" | "payee";

const idsNamed = (rule: Rule, field: NamedField): ReadonlySet<string> => {
  const held = [
    ...rule.conditions.filter((each) => each.field === field),
    ...rule.actions.flatMap((each) => (each.op === "set" && each.field === field ? [each] : [])),
  ];

  return new Set(
    held.flatMap((each) => {
      const value = ruleValue(each);

      return (isList(value) ? value : [value]).filter((id) => isText(id));
    }),
  );
};

const StatusSchema = Schema.Literals([
  "conflict",
  "duplicate",
  "disagrees",
  "stale",
  "quiet",
  "unmatched",
  "scheduled",
  "plain",
]);

type Status = typeof StatusSchema.Type;

const isStatus = Schema.is(StatusSchema);

const STATUS: Readonly<
  Record<Status, { readonly label: string; readonly holds: (rule: RuleActivity) => boolean }>
> = {
  conflict: { label: "Conflicts", holds: ({ problems }) => problems.conflict },
  duplicate: { label: "Duplicate", holds: ({ problems }) => problems.duplicate },
  disagrees: {
    label: "Disagrees with recent categories",
    holds: ({ problems }) => problems.disagrees,
  },
  stale: {
    label: "Names something hidden, closed or deleted",
    holds: ({ problems }) => problems.stale.length > 0,
  },
  quiet: { label: "No match in 12 months", holds: ({ problems }) => problems.quiet },
  unmatched: { label: "No match in this range", holds: ({ matches }) => matches === 0 },
  scheduled: { label: "Belongs to a schedule", holds: ({ schedule }) => schedule !== null },
  plain: { label: "Not on a schedule", holds: ({ schedule }) => schedule === null },
};

const countOf = (rules: readonly RuleActivity[], status: Status) =>
  rules.filter(STATUS[status].holds).length;

export interface RuleCheck {
  readonly id: string;
  readonly count: number;
  readonly open: string;
  readonly filters: FacetValue | null;
}

export const attentionItems = ({
  rules,
  uncategorizedPayees,
}: Pick<RuleOverview, "rules" | "uncategorizedPayees">): readonly RuleCheck[] => {
  const check = (id: Status, one: string, many: string): RuleCheck => {
    const count = countOf(rules, id);

    return { id, count, open: count === 1 ? one : many, filters: { status: [id] } };
  };

  const quiet = "matched nothing in 12 months";

  return [
    check(
      "conflict",
      "conflicts: same conditions, other category",
      "conflict: same conditions, other category",
    ),
    check("duplicate", "is a duplicate", "are duplicates"),
    check("disagrees", "disagrees with recent categories", "disagree with recent categories"),
    check(
      "stale",
      "names something hidden, closed or deleted",
      "name something hidden, closed or deleted",
    ),
    check("quiet", quiet, quiet),
    {
      id: "uncategorized-payees",
      count: uncategorizedPayees,
      open: `uncategorized ${uncategorizedPayees === 1 ? "payee" : "payees"} with no rule`,
      filters: null,
    },
  ];
};

export const problemsOf = (rule: RuleActivity, names: Names): readonly string[] => {
  const { conflict, disagrees, duplicate, quiet, stale } = rule.problems;
  const category = ruleCategory(rule.actions);

  return [
    ...(conflict
      ? [
          "Another rule with these conditions sets a different category. The one that runs later wins.",
        ]
      : []),
    ...(duplicate ? ["Another rule in this stage does exactly the same."] : []),
    ...(disagrees && category !== null
      ? [
          `Sets ${names.categories.get(category) ?? "a category"}, but only ${rule.carryingCategory} of its ${rule.categorized} categorized matches carry it.`,
        ]
      : []),
    ...stale.map(({ field, name, state }) =>
      state === "deleted"
        ? `Names a deleted ${fieldLabel(field).toLowerCase()}.`
        : `Names ${name ?? "an item"}, which is ${state}.`,
    ),
    ...(quiet
      ? [
          rule.lastMatch === null
            ? "Its conditions match no transaction."
            : "Its conditions match nothing from the last 12 months.",
        ]
      : []),
  ];
};

const NAMED = [
  { id: "account", label: "Names account", choices: "accounts" },
  { id: "category", label: "Names category", choices: "categories" },
  { id: "payee", label: "Names payee", choices: "payees" },
] as const;

const tally = (values: Iterable<string>): ReadonlyMap<string, number> => {
  const counts = new Map<string, number>();

  for (const value of values) {
    counts.set(value, (counts.get(value) ?? 0) + 1);
  }

  return counts;
};

const labelled = (
  counts: ReadonlyMap<string, number>,
  label: (value: string) => string,
): readonly FacetOption[] =>
  [...counts]
    .map(([value, count]) => ({ value, label: label(value), count }))
    .toSorted((a, b) => a.label.localeCompare(b.label));

const used = (options: readonly FacetOption[]) =>
  options.filter(({ count }) => count !== undefined && count > 0);

export const ruleFilterGroups = (
  rules: readonly RuleActivity[],
  choices: Pick<RuleChoices, "accounts" | "categories" | "payees">,
  names: Pick<Names, "categories">,
): readonly FacetGroup[] =>
  [
    {
      id: "status",
      label: "Status",
      options: used(
        StatusSchema.literals.map((value) => ({
          value,
          label: STATUS[value].label,
          count: countOf(rules, value),
        })),
      ),
    },
    {
      id: "stage",
      label: "Stage",
      options: used(
        STAGES.map(({ label, value }) => ({ value, label, count: inStage(rules, value).length })),
      ),
    },
    {
      id: "sets",
      label: "Sets",
      options: labelled(tally(rules.flatMap((rule) => [...setsOf(rule)])), setLabel),
    },
    {
      id: "setsCategory",
      label: "Sets category",
      options: labelled(
        tally(
          rules.flatMap(({ actions }) => {
            const category = ruleCategory(actions);

            return category === null ? [] : [category];
          }),
        ),
        (id) => names.categories.get(id) ?? "(deleted)",
      ),
    },
    ...NAMED.map(({ choices: list, id, label }) => {
      const counts = tally(rules.flatMap((rule) => [...idsNamed(rule, id)]));

      return {
        id,
        label,
        options: used(
          choices[list].map(({ depth, label: name, value }) => ({
            value,
            label: name,
            depth,
            count: counts.get(value) ?? 0,
          })),
        ),
      };
    }),
  ].filter(({ options }) => options.length > 0);

export const inStage = (rules: readonly RuleActivity[], stage: RuleStage) =>
  rules.filter((rule) => rule.stage === stage);

export const passesRuleFilters = (rule: RuleActivity, filters: FacetValue): boolean => {
  const passes = (group: string, holds: (value: string) => boolean) =>
    chosen(filters, group)?.some(holds) ?? true;

  return (
    passes("stage", (stage) => stage === rule.stage) &&
    passes("status", (status) => isStatus(status) && STATUS[status].holds(rule)) &&
    passes("sets", (set) => setsOf(rule).has(set)) &&
    passes("setsCategory", (category) => category === ruleCategory(rule.actions)) &&
    NAMED.every(({ id }) => passes(id, (value) => idsNamed(rule, id).has(value)))
  );
};

export const matchesRuleSearch = (sentence: string, query: string) =>
  sentence.toLowerCase().includes(query.trim().toLowerCase());

export const RuleSortKeySchema = Schema.Literals(["run", "condition", "action", "matches", "last"]);

export type RuleSortKey = typeof RuleSortKeySchema.Type;

export type RuleSort = Sort<RuleSortKey>;

export const DEFAULT_SORT: RuleSort = { key: "run", descending: false };

export const DESCENDING_FIRST: ReadonlySet<RuleSortKey> = new Set(["matches", "last"]);

const compareText = (a: string, b: string) =>
  a.localeCompare(b, undefined, { sensitivity: "base" });

export const sortRules = (
  rows: readonly RuleActivity[],
  { descending, key }: RuleSort,
  names: Names,
  format: Format,
): readonly RuleActivity[] => {
  const direction = descending ? -1 : 1;

  const conditionsText = ({ conditions }: Rule) =>
    conditions.map((each) => clauseText(conditionClause(each, names, format))).join(" ");

  const actionsText = ({ actions }: Rule) =>
    actions.map((each) => clauseText(actionClause(each, names, format))).join(" ");

  const byLast = (a: RuleActivity, b: RuleActivity) =>
    a.lastMatch === null || b.lastMatch === null
      ? Number(a.lastMatch === null) - Number(b.lastMatch === null)
      : direction * compareText(a.lastMatch, b.lastMatch);

  const compare = {
    run: (a: RuleActivity, b: RuleActivity) => direction * (a.position - b.position),
    condition: (a: RuleActivity, b: RuleActivity) =>
      direction * compareText(conditionsText(a), conditionsText(b)),
    action: (a: RuleActivity, b: RuleActivity) =>
      direction * compareText(actionsText(a), actionsText(b)),
    matches: (a: RuleActivity, b: RuleActivity) => direction * (a.matches - b.matches),
    last: byLast,
  }[key];

  return rows.toSorted((a, b) => compare(a, b) || a.position - b.position);
};

const TEXT_FIELDS: ReadonlySet<string> = new Set([
  "imported_payee",
  "counterparty_account",
  "payee_name",
  "notes",
]);

const conditionKey = (condition: RuleCondition) => {
  const plain = (value: RuleValue) =>
    TEXT_FIELDS.has(condition.field) && isText(value) ? value.toLowerCase() : value;

  const value = ruleValue(condition);

  return JSON.stringify({
    field: condition.field,
    op: condition.op,
    value: isList(value) ? value.map((each) => String(plain(each))).toSorted() : plain(value),
  });
};

const conditionsKey = ({ conditions, conditionsOp }: Pick<Rule, "conditions" | "conditionsOp">) =>
  JSON.stringify([
    conditions.length < 2 ? "" : conditionsOp,
    ...conditions.map(conditionKey).toSorted(),
  ]);

export const ruleWithConditions = <R extends Rule>(
  rules: readonly R[],
  wanted: Pick<Rule, "conditions" | "conditionsOp">,
  except?: string,
): R | undefined => {
  if (wanted.conditions.length === 0) {
    return undefined;
  }

  const key = conditionsKey(wanted);

  return rules.find((rule) => rule.id !== except && conditionsKey(rule) === key);
};

const REGISTER_FILTERS: ReadonlyMap<string, "payees" | "categories" | "accounts"> = new Map([
  ["payee", "payees"],
  ["category", "categories"],
  ["account", "accounts"],
]);

export interface RegisterSearch {
  readonly payees?: readonly string[];
  readonly categories?: readonly string[];
  readonly accounts?: readonly string[];
}

const isIds = Schema.is(Schema.NonEmptyArray(Schema.String));

const namedBy = (condition: RuleCondition): readonly string[] | null => {
  const value = ruleValue(condition);

  if (condition.op === "is" && isText(value)) {
    return [value];
  }

  return condition.op === "oneOf" && isIds(value) ? value : null;
};

export const registerSearchFor = ({
  conditions,
  conditionsOp,
}: Pick<Rule, "conditions" | "conditionsOp">): RegisterSearch | null => {
  if (conditions.length === 0 || (conditions.length > 1 && conditionsOp === "or")) {
    return null;
  }

  const said = conditions.flatMap((condition) => {
    const filter = REGISTER_FILTERS.get(condition.field);
    const ids = namedBy(condition);

    return filter === undefined || ids === null ? [] : [[filter, ids] as const];
  });

  const search = Object.fromEntries(said);

  return Object.keys(search).length === conditions.length ? search : null;
};

export const isIdle = ({ everyAccount, totalMatches }: RuleActivity) =>
  everyAccount && totalMatches === 0;
