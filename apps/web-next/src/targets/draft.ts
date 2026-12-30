import type { CategoryGroup } from "@reeve/contract";
import type { CategoryTargets, Schedule } from "@reeve/contract/catalog";
import { LeftoverSchema, TargetSchema } from "@reeve/contract/catalog";
import { currentMonth, firstDay } from "@reeve/contract/rules";
import {
  conflictsOf,
  defaultTarget,
  problemMessage,
  SPECIAL_INCOME_SOURCES,
  validateTarget,
} from "@reeve/contract/targets";
import type { LeftoverRule, Target, TargetKind } from "@reeve/contract/targets";
import { Schema } from "effect";

export const EntrySchema = Schema.Struct({ key: Schema.String, target: TargetSchema });

export type Entry = typeof EntrySchema.Type;

const LeftoverChoiceSchema = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("keep") }),
  Schema.Struct({ kind: Schema.Literal("give-back") }),
  Schema.Struct({ kind: Schema.Literal("send"), to: Schema.NullOr(Schema.String) }),
  Schema.Struct({ kind: Schema.Literal("pool-give"), pool: Schema.String }),
]);

export type LeftoverChoice = typeof LeftoverChoiceSchema.Type;

const PoolRuleSchema = Schema.Struct({
  key: Schema.String,
  kind: Schema.Literals(["pool-receive", "pool-cover"]),
  pool: Schema.String,
  weight: Schema.Finite,
});

export type PoolRule = typeof PoolRuleSchema.Type;

export const LeftoverFormSchema = Schema.Struct({
  choice: LeftoverChoiceSchema,
  collect: Schema.NullOr(Schema.Finite),
  pools: Schema.Array(PoolRuleSchema),
  extra: Schema.Array(LeftoverSchema),
});

export type LeftoverForm = typeof LeftoverFormSchema.Type;

export const TargetDraftSchema = Schema.Struct({
  entries: Schema.Array(EntrySchema),
  leftovers: LeftoverFormSchema,
});

export type TargetDraft = typeof TargetDraftSchema.Type;

type Destination = Extract<LeftoverRule, { kind: "give-back" | "send" | "pool-give" }>;

const isDestination = (rule: LeftoverRule): rule is Destination =>
  rule.kind === "give-back" || rule.kind === "send" || rule.kind === "pool-give";

export const leftoverForm = (rules: readonly LeftoverRule[]): LeftoverForm => {
  const destination = rules.find(isDestination);
  const collect = rules.find((rule) => rule.kind === "receive");

  return {
    choice: destination ?? { kind: "keep" },
    collect: collect?.weight ?? null,
    pools: rules.flatMap((rule, index): readonly PoolRule[] => {
      if (rule.kind === "pool-receive") {
        return [{ ...rule, key: `pool-${index}` }];
      }

      return rule.kind === "pool-cover" ? [{ ...rule, weight: 1, key: `pool-${index}` }] : [];
    }),
    extra: rules.filter(
      (rule) =>
        (isDestination(rule) && rule !== destination) ||
        (rule.kind === "receive" && rule !== collect),
    ),
  };
};

const destinationRules = (choice: LeftoverChoice): readonly LeftoverRule[] | null => {
  if (choice.kind === "send") {
    return choice.to === null ? null : [{ kind: "send", to: choice.to }];
  }

  if (choice.kind === "pool-give") {
    const pool = choice.pool.trim();

    return pool === "" ? null : [{ kind: "pool-give", pool }];
  }

  return choice.kind === "give-back" ? [{ kind: "give-back" }] : [];
};

const poolRule = ({ kind, pool, weight }: PoolRule): LeftoverRule =>
  kind === "pool-receive"
    ? { kind, pool: pool.trim(), weight }
    : { kind: "pool-cover", pool: pool.trim() };

export const leftoverRules = ({
  choice,
  collect,
  extra,
  pools,
}: LeftoverForm): readonly LeftoverRule[] | null => {
  const destination = destinationRules(choice);

  if (destination === null || pools.some(({ pool }) => pool.trim() === "")) {
    return null;
  }

  return [
    ...destination,
    ...(collect === null ? [] : [{ kind: "receive", weight: collect } as const]),
    ...pools.map(poolRule),
    ...extra,
  ];
};

export const withChoice = (form: LeftoverForm, kind: LeftoverChoice["kind"]): LeftoverForm => {
  if (kind === "send") {
    return { ...form, choice: { kind, to: null } };
  }

  return { ...form, choice: kind === "pool-give" ? { kind, pool: "" } : { kind } };
};

export const withPool = (
  form: LeftoverForm,
  key: string,
  change: Partial<Pick<PoolRule, "kind" | "pool" | "weight">>,
): LeftoverForm => ({
  ...form,
  pools: form.pools.map((rule) => (rule.key === key ? { ...rule, ...change } : rule)),
});

export const withoutPool = (form: LeftoverForm, key: string): LeftoverForm => ({
  ...form,
  pools: form.pools.filter((rule) => rule.key !== key),
});

export const withNewPool = (form: LeftoverForm, key: string): LeftoverForm => ({
  ...form,
  pools: [...form.pools, { key, kind: "pool-receive", pool: "", weight: 1 }],
});

export const draftOf = ({
  leftovers,
  targets,
}: Pick<CategoryTargets, "leftovers" | "targets">): TargetDraft => ({
  entries: targets.map((target, index) => ({ key: `saved-${index}`, target })),
  leftovers: leftoverForm(leftovers),
});

export interface EditorContext {
  readonly month: string;
  readonly schedules: readonly { readonly name: string; readonly completed: boolean }[];
  readonly incomes: readonly { readonly id: string; readonly name: string }[];
}

export interface ContextSources {
  readonly month: string;
  readonly schedules: readonly Pick<Schedule, "completed" | "name">[];
  readonly groups: readonly CategoryGroup[];
}

export const contextOf = ({ groups, month, schedules }: ContextSources): EditorContext => ({
  month,
  schedules: schedules.flatMap(({ completed, name }) =>
    name === null || name === "" ? [] : [{ name, completed }],
  ),
  incomes: groups.flatMap(({ categories, isIncome }) =>
    isIncome ? categories.map(({ id, name }) => ({ id, name })) : [],
  ),
});

export const startOf = ({ month }: Pick<EditorContext, "month">): string => firstDay(month);

export const newTarget = (kind: TargetKind, { month, schedules }: EditorContext): Target => {
  const target = defaultTarget(kind, month);
  const next = schedules.find(({ completed }) => !completed);

  return target.type === "schedule" && next !== undefined
    ? { ...target, schedule: next.name }
    : target;
};

export interface DraftCheck {
  readonly problems: readonly (string | null)[];
  readonly conflicts: readonly { readonly kind: string; readonly message: string }[];
  readonly isValid: boolean;
}

export const checkDraft = (
  targets: readonly Target[],
  { incomes, schedules }: EditorContext,
  month = currentMonth(),
): DraftCheck => {
  const incomeSources = new Set<string>([
    ...SPECIAL_INCOME_SOURCES,
    ...incomes.flatMap(({ id, name }) => [id, name.toLowerCase()]),
  ]);

  const problems = targets.map((target) => {
    const problem = validateTarget(target, { schedules, month, incomeSources });

    return problem === null ? null : problemMessage(problem);
  });

  const conflicts = conflictsOf(targets).map((conflict) => ({
    kind: conflict.kind,
    message: problemMessage(conflict),
  }));

  return {
    problems,
    conflicts,
    isValid: conflicts.length === 0 && problems.every((problem) => problem === null),
  };
};
