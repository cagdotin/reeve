import { Match, Predicate } from "effect";

export interface TargetCap {
  readonly amount: number;
  readonly period: "monthly" | "weekly" | "daily";
  readonly start: string | null;
  readonly hold: boolean;
}

export interface TargetAdjustment {
  readonly by: number;
  readonly unit: "percent" | "fixed";
}

interface Prioritized {
  readonly priority: number;
}

export interface SimpleTarget extends Prioritized {
  readonly type: "simple";
  readonly monthly: number | null;
  readonly cap: TargetCap | null;
}

export interface PeriodicTarget extends Prioritized {
  readonly type: "periodic";
  readonly amount: number;
  readonly period: "day" | "week" | "month" | "year";
  readonly every: number;
  readonly starting: string;
  readonly cap: TargetCap | null;
}

export interface ByTarget extends Prioritized {
  readonly type: "by";
  readonly amount: number;
  readonly month: string;
  readonly repeat: { readonly unit: "month" | "year"; readonly every: number } | null;
  readonly spendFrom: string | null;
}

export interface PercentageTarget extends Prioritized {
  readonly type: "percentage";
  readonly percent: number;
  readonly of: string;
  readonly previous: boolean;
}

export interface ScheduleTarget extends Prioritized {
  readonly type: "schedule";
  readonly schedule: string;
  readonly full: boolean;
  readonly adjustment: TargetAdjustment | null;
}

export interface AverageTarget extends Prioritized {
  readonly type: "average";
  readonly months: number;
  readonly adjustment: TargetAdjustment | null;
}

export interface CopyTarget extends Prioritized {
  readonly type: "copy";
  readonly monthsAgo: number;
}

export interface RemainderTarget {
  readonly type: "remainder";
  readonly weight: number;
  readonly cap: TargetCap | null;
}

export interface GoalTarget {
  readonly type: "goal";
  readonly amount: number;
}

export type Target =
  | SimpleTarget
  | PeriodicTarget
  | ByTarget
  | PercentageTarget
  | ScheduleTarget
  | AverageTarget
  | CopyTarget
  | RemainderTarget
  | GoalTarget;

export type LeftoverRule =
  | { readonly kind: "give-back" }
  | { readonly kind: "send"; readonly to: string }
  | { readonly kind: "receive"; readonly weight: number }
  | { readonly kind: "pool-give"; readonly pool: string }
  | { readonly kind: "pool-receive"; readonly pool: string; readonly weight: number }
  | { readonly kind: "pool-cover"; readonly pool: string };

export const SPECIAL_INCOME_SOURCES = ["all income", "available funds"] as const;

export const TARGET_KINDS = [
  "fixed",
  "save-by",
  "top-up",
  "goal",
  "schedule",
  "percentage",
  "history",
  "remainder",
] as const;

export type TargetKind = (typeof TARGET_KINDS)[number];

export const KIND_INFO: Record<
  TargetKind,
  { readonly label: string; readonly description: string; readonly common: boolean }
> = {
  fixed: {
    label: "Budget the same amount",
    description: "Put a set amount in every month, or every few weeks.",
    common: true,
  },
  "save-by": {
    label: "Save up by a date",
    description: "Spread an amount over the months until you need it. Good for yearly bills.",
    common: true,
  },
  "top-up": {
    label: "Top up to an amount",
    description: "Refill the balance to the same amount each month, so it never piles up.",
    common: true,
  },
  goal: {
    label: "Track a savings goal",
    description: "Set a balance to reach. Nothing is budgeted for you; you see your progress.",
    common: true,
  },
  schedule: {
    label: "Cover a scheduled bill",
    description: "Budget what one of your schedules will cost.",
    common: false,
  },
  percentage: {
    label: "A share of income",
    description: "Put a percent of what you earn into this category.",
    common: false,
  },
  history: {
    label: "Based on past months",
    description: "Use what you spent on average, or what you budgeted before.",
    common: false,
  },
  remainder: {
    label: "Whatever is left",
    description: "Share out what is still unbudgeted after every other target.",
    common: false,
  },
};

export const kindOf = (target: Target): TargetKind =>
  Match.value(target).pipe(
    Match.discriminatorsExhaustive("type")({
      simple: ({ monthly, cap }): TargetKind =>
        monthly === null && cap !== null ? "top-up" : "fixed",
      periodic: (): TargetKind => "fixed",
      by: (): TargetKind => "save-by",
      percentage: (): TargetKind => "percentage",
      schedule: (): TargetKind => "schedule",
      average: (): TargetKind => "history",
      copy: (): TargetKind => "history",
      remainder: (): TargetKind => "remainder",
      goal: (): TargetKind => "goal",
    }),
  );

const shiftMonth = (month: string, count: number): string => {
  const [year = Number.NaN, m = Number.NaN] = month.split("-").map(Number);
  const index = year * 12 + (m - 1) + count;

  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;
};

const DEFAULT_TARGETS: Record<TargetKind, (month: string, priority: number) => Target> = {
  fixed: (_, priority) => ({ type: "simple", priority, monthly: 10_000, cap: null }),
  "save-by": (month, priority) => ({
    type: "by",
    priority,
    amount: 120_000,
    month: shiftMonth(month, 11),
    repeat: null,
    spendFrom: null,
  }),
  "top-up": (_, priority) => ({
    type: "simple",
    priority,
    monthly: null,
    cap: { amount: 30_000, period: "monthly", start: null, hold: false },
  }),
  goal: () => ({ type: "goal", amount: 100_000 }),
  schedule: (_, priority) => ({
    type: "schedule",
    priority,
    schedule: "",
    full: false,
    adjustment: null,
  }),
  percentage: (_, priority) => ({
    type: "percentage",
    priority,
    percent: 10,
    of: "all income",
    previous: false,
  }),
  history: (_, priority) => ({ type: "average", priority, months: 3, adjustment: null }),
  remainder: () => ({ type: "remainder", weight: 1, cap: null }),
};

export const defaultTarget = (kind: TargetKind, month: string, priority = 0): Target =>
  DEFAULT_TARGETS[kind](month, priority);

export interface SentenceContext {
  readonly money: (cents: number) => string;
  readonly categoryName: (id: string) => string | undefined;
  readonly self?: string;
}

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

export const monthName = (month: string): string => {
  const [year = Number.NaN, m = Number.NaN] = month.split("-").map(Number);

  return `${MONTHS[m - 1] ?? month} ${year}`;
};

const dayName = (day: string): string => {
  const [year = Number.NaN, m = Number.NaN, d = Number.NaN] = day.split("-").map(Number);

  return `${MONTHS[m - 1]?.slice(0, 3) ?? ""} ${d}, ${year}`;
};

const plural = (count: number, unit: string) => (count === 1 ? unit : `${count} ${unit}s`);

const hasText = (value: string | null): value is string => value !== null && value !== "";

const capPhrase = (cap: TargetCap, context: SentenceContext) => {
  const amount = context.money(cap.amount);

  const per = Match.value(cap.period).pipe(
    Match.when(
      "weekly",
      () => ` a week (weeks from ${hasText(cap.start) ? dayName(cap.start) : "?"})`,
    ),
    Match.when("daily", () => " a day"),
    Match.when("monthly", () => ""),
    Match.exhaustive,
  );

  return `${amount}${per}`;
};

const adjustmentPhrase = (adjustment: TargetAdjustment | null, context: SentenceContext) => {
  if (adjustment === null || adjustment.by === 0) {
    return "";
  }

  const amount =
    adjustment.unit === "percent"
      ? `${Math.abs(adjustment.by)}%`
      : context.money(Math.abs(adjustment.by));

  return `, ${adjustment.by > 0 ? "plus" : "minus"} ${amount}`;
};

const sourceName = (of: string, context: SentenceContext): string =>
  Match.value(of.toLowerCase()).pipe(
    Match.when("all income", () => "all income"),
    Match.when("available funds", () => "the money available to budget"),
    Match.orElse(() => context.categoryName(of) ?? of),
  );

const untilCap = (base: string, cap: TargetCap | null, context: SentenceContext): string =>
  cap === null ? base : `${base}, until the balance reaches ${capPhrase(cap, context)}`;

const describeBy = (target: ByTarget, { money }: SentenceContext): string => {
  let sentence = `Save ${money(target.amount)} by ${monthName(target.month)}`;

  if (target.repeat) {
    sentence += `, then again every ${plural(target.repeat.every, target.repeat.unit)}`;
  }

  if (hasText(target.spendFrom)) {
    sentence += `, spending from ${monthName(target.spendFrom)}`;
  }

  return sentence;
};

export const describeTarget = (target: Target, context: SentenceContext): string => {
  const { money } = context;

  return Match.value(target).pipe(
    Match.discriminatorsExhaustive("type")({
      simple: ({ monthly, cap }) =>
        monthly === null && cap !== null
          ? `Top up to ${capPhrase(cap, context)} each month`
          : untilCap(`Budget ${money(monthly ?? 0)} each month`, cap, context),
      periodic: ({ amount, every, period, starting, cap }) =>
        untilCap(
          `Budget ${money(amount)} every ${plural(every, period)}, from ${dayName(starting)}`,
          cap,
          context,
        ),
      by: (by) => describeBy(by, context),
      percentage: ({ percent, previous, of }) =>
        `Budget ${percent}% of ${previous ? "last month's " : ""}${sourceName(of, context)}`,
      schedule: ({ full, schedule, adjustment }) =>
        `${full ? "Budget the whole of" : "Save up for"} the bill "${schedule}"${adjustmentPhrase(adjustment, context)}`,
      average: ({ months, adjustment }) =>
        `Budget the average spent over the last ${plural(months, "month")}${adjustmentPhrase(adjustment, context)}`,
      copy: ({ monthsAgo }) => `Budget the same as ${plural(monthsAgo, "month")} ago`,
      remainder: ({ weight, cap }) =>
        untilCap(
          weight === 1
            ? "Budget a share of whatever is left"
            : `Budget a share (weight ${weight}) of whatever is left`,
          cap,
          context,
        ),
      goal: ({ amount }) => `Reach a balance of ${money(amount)}`,
    }),
  );
};

export const monthsUntil = (month: string, from: string): number => {
  const [ty = Number.NaN, tm = Number.NaN] = month.split("-").map(Number);
  const [fy = Number.NaN, fm = Number.NaN] = from.split("-").map(Number);

  return (ty - fy) * 12 + (tm - fm);
};

const shareSuffix = (weight: number): string => (weight === 1 ? "" : ` (share ${weight})`);

export const describeLeftover = (rule: LeftoverRule, context: SentenceContext): string =>
  Match.value(rule).pipe(
    Match.discriminatorsExhaustive("kind")({
      "give-back": () => "At month end, give leftover money back to To Budget",
      send: ({ to }) =>
        `At month end, send leftover money to ${context.categoryName(to) ?? "another category"}`,
      receive: ({ weight }) =>
        `At month end, collect money other categories give back${shareSuffix(weight)}`,
      "pool-give": ({ pool }) => `At month end, put leftover money in the pool "${pool}"`,
      "pool-receive": ({ pool, weight }) =>
        pool.trim().toLowerCase() === context.self?.trim().toLowerCase()
          ? "At month end, collect leftover money other categories send here"
          : `At month end, take money from the pool "${pool}"${shareSuffix(weight)}`,
      "pool-cover": ({ pool }) => `At month end, cover overspending from the pool "${pool}"`,
    }),
  );

export type TargetProblem =
  | { readonly kind: "schedule-not-found"; readonly name: string }
  | { readonly kind: "percentage-out-of-range"; readonly percent: number }
  | { readonly kind: "percentage-no-source" }
  | { readonly kind: "percentage-source-not-found"; readonly source: string }
  | { readonly kind: "by-no-month" }
  | { readonly kind: "by-target-past"; readonly month: string }
  | { readonly kind: "spend-no-from" }
  | { readonly kind: "spend-from-after-target" }
  | { readonly kind: "adjustment-out-of-range" }
  | { readonly kind: "amount-not-positive" }
  | { readonly kind: "count-not-positive" }
  | { readonly kind: "weekly-cap-no-start" };

export type TargetConflict =
  | { readonly kind: "percent-over-100"; readonly total: number }
  | { readonly kind: "schedule-priority-mismatch" }
  | { readonly kind: "more-than-one-cap" }
  | { readonly kind: "more-than-one-spend" }
  | { readonly kind: "more-than-one-goal" };

export interface ValidationContext {
  readonly schedules: readonly { readonly name: string; readonly completed: boolean }[];
  readonly month: string;
  readonly incomeSources?: ReadonlySet<string>;
}

const isValidMonth = (month: string | null | undefined): month is string =>
  Predicate.isString(month) && /^\d{4}-(?:0[1-9]|1[0-2])$/u.test(month);

const adjustmentOutOfRange = (adjustment: TargetAdjustment | null) =>
  adjustment !== null &&
  adjustment.unit === "percent" &&
  (adjustment.by <= -100 || adjustment.by > 1000);

const capOf = (target: Target): TargetCap | null =>
  target.type === "simple" || target.type === "periodic" || target.type === "remainder"
    ? target.cap
    : null;

const outOfRangeAdjustment = (adjustment: TargetAdjustment | null): TargetProblem | null =>
  adjustmentOutOfRange(adjustment) ? { kind: "adjustment-out-of-range" } : null;

const capProblem = (cap: TargetCap | null): TargetProblem | null => {
  if (cap === null) {
    return null;
  }

  if (cap.amount <= 0) {
    return { kind: "amount-not-positive" };
  }

  return cap.period === "weekly" && !hasText(cap.start) ? { kind: "weekly-cap-no-start" } : null;
};

const scheduleProblem = (
  target: ScheduleTarget,
  context: ValidationContext,
): TargetProblem | null => {
  if (!target.schedule) {
    return { kind: "schedule-not-found", name: "" };
  }

  const match = context.schedules.find((schedule) => schedule.name === target.schedule);

  if (!match || match.completed) {
    return { kind: "schedule-not-found", name: target.schedule };
  }

  return outOfRangeAdjustment(target.adjustment);
};

const percentageProblem = (
  target: PercentageTarget,
  context: ValidationContext,
): TargetProblem | null => {
  if (!target.of) {
    return { kind: "percentage-no-source" };
  }

  if (target.percent <= 0 || target.percent > 100) {
    return { kind: "percentage-out-of-range", percent: target.percent };
  }

  const sources = context.incomeSources;

  if (sources && !sources.has(target.of) && !sources.has(target.of.toLowerCase())) {
    return { kind: "percentage-source-not-found", source: target.of };
  }

  return null;
};

const spendFromProblem = (target: ByTarget): TargetProblem | null => {
  if (target.spendFrom === null) {
    return null;
  }

  if (!isValidMonth(target.spendFrom)) {
    return { kind: "spend-no-from" };
  }

  return monthsUntil(target.month, target.spendFrom) < 0
    ? { kind: "spend-from-after-target" }
    : null;
};

const byProblem = (target: ByTarget, context: ValidationContext): TargetProblem | null => {
  if (!isValidMonth(target.month)) {
    return { kind: "by-no-month" };
  }

  if (target.amount <= 0) {
    return { kind: "amount-not-positive" };
  }

  if (target.repeat !== null && target.repeat.every < 1) {
    return { kind: "count-not-positive" };
  }

  if (monthsUntil(target.month, context.month) < 0 && target.repeat === null) {
    return { kind: "by-target-past", month: target.month };
  }

  return spendFromProblem(target);
};

const countProblem = (count: number): TargetProblem | null =>
  count < 1 ? { kind: "count-not-positive" } : null;

export const validateTarget = (target: Target, context: ValidationContext): TargetProblem | null =>
  capProblem(capOf(target)) ??
  Match.value(target).pipe(
    Match.discriminatorsExhaustive("type")({
      schedule: (schedule): TargetProblem | null => scheduleProblem(schedule, context),
      average: ({ months, adjustment }): TargetProblem | null =>
        countProblem(months) ?? outOfRangeAdjustment(adjustment),
      copy: ({ monthsAgo }): TargetProblem | null => countProblem(monthsAgo),
      percentage: (percentage): TargetProblem | null => percentageProblem(percentage, context),
      by: (by): TargetProblem | null => byProblem(by, context),
      simple: ({ monthly, cap }): TargetProblem | null =>
        monthly === null && cap === null ? { kind: "amount-not-positive" } : null,
      periodic: ({ every }): TargetProblem | null => countProblem(every),
      remainder: ({ weight }): TargetProblem | null => countProblem(weight),
      goal: ({ amount }): TargetProblem | null =>
        amount <= 0 ? { kind: "amount-not-positive" } : null,
    }),
  );

export const validatePercentageAllocation = (targets: readonly Target[]): TargetConflict | null => {
  const bySource = new Map<string, number>();

  for (const target of targets) {
    if (target.type !== "percentage" || !target.of) {
      continue;
    }

    const key = `${target.previous}|${target.of.toLocaleLowerCase()}`;
    bySource.set(key, (bySource.get(key) ?? 0) + target.percent);
  }

  const max = Math.max(0, ...bySource.values());

  return max > 100 ? { kind: "percent-over-100", total: max } : null;
};

export const validateSchedulePriorities = (targets: readonly Target[]): TargetConflict | null => {
  const priorities = new Set<number>();

  for (const target of targets) {
    if (target.type === "schedule" || (target.type === "by" && target.spendFrom === null)) {
      priorities.add(target.priority);
    }
  }

  return priorities.size > 1 ? { kind: "schedule-priority-mismatch" } : null;
};

export const validateCategoryRules = (targets: readonly Target[]): TargetConflict | null => {
  if (targets.filter((target) => capOf(target) !== null).length > 1) {
    return { kind: "more-than-one-cap" };
  }

  if (targets.filter((target) => target.type === "by" && target.spendFrom !== null).length > 1) {
    return { kind: "more-than-one-spend" };
  }

  if (targets.filter((target) => target.type === "goal").length > 1) {
    return { kind: "more-than-one-goal" };
  }

  return null;
};

export const conflictsOf = (targets: readonly Target[]): TargetConflict[] =>
  [
    validatePercentageAllocation(targets),
    validateSchedulePriorities(targets),
    validateCategoryRules(targets),
  ].filter((conflict) => conflict !== null);

export const problemMessage = (problem: TargetProblem | TargetConflict): string =>
  Match.value(problem).pipe(
    Match.discriminatorsExhaustive("kind")({
      "schedule-not-found": ({ name }) =>
        name ? `There is no active schedule called "${name}".` : "Pick a schedule.",
      "percentage-out-of-range": () => "The percent must be more than 0 and at most 100.",
      "percentage-no-source": () => "Pick which income to take a share of.",
      "percentage-source-not-found": ({ source }) =>
        `There is no income category called "${source}".`,
      "by-no-month": () => "Pick the month you need the money by.",
      "by-target-past": ({ month }) =>
        `${monthName(month)} has passed. Pick a later month, or make it repeat.`,
      "spend-no-from": () => "Pick the month you start spending from.",
      "spend-from-after-target": () =>
        "You can't start spending after the month you need the money by.",
      "adjustment-out-of-range": () => "A percent change must be above -100% and at most 1000%.",
      "amount-not-positive": () => "Enter an amount above zero.",
      "count-not-positive": () => "Enter a number of at least 1.",
      "weekly-cap-no-start": () => "Pick the day the weeks start on.",
      "percent-over-100": ({ total }) =>
        `These targets take ${total}% of one income. Keep it at 100% or less.`,
      "schedule-priority-mismatch": () =>
        "Bills and save-by-date targets in one category must share a priority.",
      "more-than-one-cap": () => "Only one target in a category can stop at a balance.",
      "more-than-one-spend": () => "Only one save-by-date target in a category can spend early.",
      "more-than-one-goal": () => "A category can have only one savings goal.",
    }),
  );

export const targetProblems = (
  targets: readonly Target[],
  context: ValidationContext,
): string[] => [
  ...targets.flatMap((target, index) => {
    const problem = validateTarget(target, context);

    return problem === null ? [] : [`Target ${index + 1}: ${problemMessage(problem)}`];
  }),
  ...conflictsOf(targets).map(problemMessage),
];
