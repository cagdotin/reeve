import { Predicate } from "effect";
import type { TemplateCategory, TemplateEnv } from "./context.ts";
import { amountToInteger, months, parse } from "./months.ts";
import {
  getDateWithSkippedWeekend,
  getNextDate,
  getOccurrencesBetween,
  isRecurrence,
} from "./recur.ts";
import type { DateCondition, Recurrence } from "./recur.ts";
import { parseBetweenAmount } from "../rules/condition.ts";
import { isRuleValue } from "../rules/value.ts";
import type { ScheduleTemplate, Template } from "./types.ts";
import { defined } from "../defined.ts";

export interface StoredCondition {
  readonly field: string;
  readonly op: string;
  readonly value: unknown;
}

export interface StoredSchedule {
  readonly id: string;
  readonly name: string | null;
  readonly completed: boolean;
  readonly nextDate: string | null;
  readonly conditions: readonly StoredCondition[];
  readonly actions: readonly unknown[];
}

export interface ScheduledTransaction {
  readonly date: string;
  readonly amount: number;
  readonly schedule: string | null;
  readonly category: string | null;
}

export interface TransactionQuery {
  readonly category?: string;
  readonly schedules?: readonly string[];
  readonly unlinked?: boolean;
  readonly after?: string;
  readonly from?: string;
  readonly before?: string;
}

export interface ScheduleStore {
  readonly active: () => readonly { readonly id: string; readonly name: string | null }[];
  readonly find: (ref: {
    readonly scheduleId?: string | undefined;
    readonly name?: string | undefined;
  }) => StoredSchedule | undefined;
  readonly transactions: (query: TransactionQuery) => readonly ScheduledTransaction[];
}

export const extractScheduleConds = (conditions: readonly StoredCondition[]) => ({
  payee: conditions.find((cond) => cond.op === "is" && cond.field === "payee") ?? null,
  account: conditions.find((cond) => cond.op === "is" && cond.field === "account") ?? null,
  amount:
    conditions.find(
      (cond) =>
        (cond.op === "is" || cond.op === "isapprox" || cond.op === "isbetween") &&
        cond.field === "amount",
    ) ?? null,
  date:
    conditions.find(
      (cond) => (cond.op === "is" || cond.op === "isapprox") && cond.field === "date",
    ) ?? null,
});

interface ScheduleAction {
  readonly op?: unknown;
  readonly field?: unknown;
  readonly value?: unknown;
  readonly splitIndex?: unknown;
  readonly method?: unknown;
  readonly options?: unknown;
}

const isScheduleAction = (item: unknown): item is ScheduleAction => Predicate.isObject(item);

const splitIndexOf = ({ splitIndex, options }: ScheduleAction): number => {
  const index =
    splitIndex ?? (Predicate.hasProperty(options, "splitIndex") ? options.splitIndex : 0);

  return Predicate.isNumber(index) ? index : 0;
};

const splitMethodOf = ({ op, method, options }: ScheduleAction) =>
  op === "set-split-amount"
    ? (method ?? (Predicate.hasProperty(options, "method") ? options.method : undefined))
    : undefined;

const setAmountOf = ({ op, field, value }: ScheduleAction): number | undefined =>
  op === "set" && field === "amount" && Predicate.isNumber(value) ? value : undefined;

interface SplitChild {
  amount: number;
  category: string | null;
}

interface ExecutedSchedule {
  readonly amount: number;
  readonly subtransactions?: readonly SplitChild[];
}

const sumOf = (amounts: Iterable<number>): number => {
  let sum = 0;

  for (const amount of amounts) {
    sum += amount;
  }

  return sum;
};

const setOnChild = (child: SplitChild, action: ScheduleAction) => {
  if (action.op === "set" && action.field === "category") {
    child.category = Predicate.isString(action.value) ? action.value : null;

    return;
  }

  const fixed =
    splitMethodOf(action) === "fixed-amount" && Predicate.isNumber(action.value)
      ? action.value
      : undefined;

  child.amount = setAmountOf(action) ?? fixed ?? child.amount;
};

const splitChildren = (parentAmount: number, childActions: readonly ScheduleAction[]) => {
  const children = new Map<number, SplitChild>();

  const childAt = (index: number) => {
    const child = children.get(index) ?? { amount: 0, category: null };
    children.set(index, child);

    return child;
  };

  for (const action of childActions) {
    setOnChild(childAt(splitIndexOf(action)), action);
  }

  const remainder = () => parentAmount - sumOf([...children.values()].map((child) => child.amount));

  const afterFixed = remainder();

  for (const action of childActions) {
    if (splitMethodOf(action) === "fixed-percent") {
      childAt(splitIndexOf(action)).amount = Math.round(
        afterFixed * (Number(action.value ?? 0) / 100),
      );
    }
  }

  const remainders = childActions.flatMap((action) =>
    splitMethodOf(action) === "remainder" ? [splitIndexOf(action)] : [],
  );

  if (remainders.length > 0) {
    const each = Math.round(remainder() / remainders.length);

    for (const index of remainders) {
      childAt(index).amount = each;
    }

    childAt(Math.max(...remainders)).amount += remainder();
  }

  return [...children].toSorted(([a], [b]) => a - b).map(([, child]) => child);
};

export const execScheduleActions = (
  amount: number,
  stored: readonly unknown[],
): ExecutedSchedule => {
  const actions = stored.filter(isScheduleAction);
  let parentAmount = amount;

  for (const action of actions) {
    if (splitIndexOf(action) === 0) {
      parentAmount = setAmountOf(action) ?? parentAmount;
    }
  }

  const childActions = actions.filter((action) => splitIndexOf(action) > 0);

  return childActions.length === 0
    ? { amount: parentAmount }
    : { amount: parentAmount, subtransactions: splitChildren(parentAmount, childActions) };
};

export interface ScheduleTemplateTarget {
  readonly template: ScheduleTemplate;
  readonly name: string;
  target: number;
  readonly perOccurrenceAmount: number;
  readonly nextDateString: string;
  readonly storedNextDate: string | null;
  readonly scheduleId: string;
  readonly targetInterval: number;
  readonly targetFrequency: string | undefined;
  readonly numMonths: number;
  readonly completed: boolean;
  readonly full: boolean;
  readonly repeat: boolean;
  readonly dateConditions: DateCondition;
  readonly isPastDue: boolean;
}

const nextDateOf = (date: DateCondition, from: string, noSkipWeekend = false) =>
  getNextDate(date, parse(from), noSkipWeekend) ?? from;

const scheduledAmount = (condition: StoredCondition | null): number => {
  const value = condition?.value;

  if (condition?.op === "isbetween" && isRuleValue(value)) {
    const range = parseBetweenAmount(value);

    return range?.type === "between" ? Math.round(range.num1 + range.num2) / 2 : 0;
  }

  return Predicate.isNumber(value) ? value : 0;
};

const adjusted = (amount: number, { adjustment, adjustmentType }: ScheduleTemplate): number => {
  if (adjustment === undefined || adjustmentType === undefined) {
    return amount;
  }

  return adjustmentType === "percent"
    ? amount * (1 + adjustment / 100)
    : amount + (amount < 0 ? -1 : 1) * amountToInteger(adjustment);
};

const dateConditionOf = (condition: StoredCondition | null): DateCondition | null => {
  const value = condition?.value;

  return condition !== null && (Predicate.isString(value) || isRecurrence(value))
    ? { op: condition.op, value }
    : null;
};

const amountInCategory = (
  { amount, subtransactions }: ExecutedSchedule,
  category: string,
): number => {
  const splits = subtransactions?.filter((split) => split.category === category) ?? [];

  return splits.length === 0 ? amount : sumOf(splits.map((split) => split.amount));
};

const targetInMonth = (
  { dateConditions, target, numMonths }: ScheduleTemplateTarget,
  recurrence: Recurrence,
  currentMonth: string,
): number => {
  let monthlyTarget = 0;
  const nextMonth = months.addMonths(currentMonth, numMonths + 1);

  const adjust = (base: string) =>
    recurrence.skipWeekend === true
      ? months.dayFromDate(getDateWithSkippedWeekend(parse(base), recurrence.weekendSolveMode))
      : base;

  let nextBaseDate = nextDateOf(dateConditions, currentMonth, true);

  while (adjust(nextBaseDate) < nextMonth) {
    monthlyTarget += -target;
    const currentDate = nextBaseDate;
    nextBaseDate = nextDateOf(dateConditions, months.addDays(nextBaseDate, 1), true);

    if (months.differenceInCalendarDays(nextBaseDate, currentDate) === 0) {
      break;
    }
  }

  return -monthlyTarget;
};

export interface ScheduleList {
  readonly t: ScheduleTemplateTarget[];
}

const scheduleTarget = (
  template: ScheduleTemplate,
  currentMonth: string,
  category: TemplateCategory,
  env: TemplateEnv,
): ScheduleTemplateTarget => {
  const stored = env.schedules.find({ scheduleId: template.scheduleId, name: template.name });

  if (stored === undefined) {
    throw new Error(`Schedule ${template.name ?? template.scheduleId} does not exist`);
  }

  const { date, amount } = extractScheduleConds(stored.conditions);
  const dateConditions = dateConditionOf(date);

  if (dateConditions === null) {
    throw new Error(`Schedule ${stored.name ?? stored.id} has no date`);
  }

  const nextDateString = nextDateOf(dateConditions, currentMonth);

  const executed = execScheduleActions(
    Math.round(adjusted(scheduledAmount(amount), template)),
    stored.actions,
  );

  const target = (category.isIncome ? 1 : -1) * amountInCategory(executed, category.id);
  const recurrence = isRecurrence(dateConditions.value) ? dateConditions.value : null;
  const interval = recurrence?.interval ?? 0;
  const numMonths = months.differenceInCalendarMonths(nextDateString, currentMonth);

  const entry: ScheduleTemplateTarget = {
    template,
    target,
    perOccurrenceAmount: target,
    nextDateString,
    storedNextDate: stored.nextDate,
    scheduleId: stored.id,
    targetInterval: interval === 0 ? 1 : interval,
    targetFrequency: recurrence?.frequency,
    numMonths,
    completed: stored.completed,
    full: template.full ?? false,
    repeat: recurrence !== null,
    name: stored.name ?? template.name ?? "",
    dateConditions,
    isPastDue: numMonths < 0,
  };

  if (!entry.completed && recurrence !== null && !entry.isPastDue) {
    entry.target = targetInMonth(entry, recurrence, currentMonth);
  }

  return entry;
};

export const createScheduleList = (
  templates: readonly ScheduleTemplate[],
  currentMonth: string,
  category: TemplateCategory,
  env: TemplateEnv,
): ScheduleList => ({
  t: templates.map((template) => scheduleTarget(template, currentMonth, category, env)),
});

const FORECAST_MONTHS = 60;

const LINKED_PAYMENT_SEARCH_MONTHS = 25;

const linkedSearchStart = (rangeStart: string) =>
  `${months.subMonths(rangeStart, LINKED_PAYMENT_SEARCH_MONTHS)}-01`;

const linkedSearchEnd = (rangeEnd: string) =>
  `${months.addMonths(rangeEnd, LINKED_PAYMENT_SEARCH_MONTHS)}-01`;

const firstIndexFrom = (dates: readonly string[], day: string) => {
  let low = 0;
  let high = dates.length;

  while (low < high) {
    const mid = Math.floor((low + high) / 2);

    if (defined(dates[mid]) < day) {
      low = mid + 1;
    } else {
      high = mid;
    }
  }

  return low;
};

const monthsBetween = (month: string, day: string) =>
  (Number(day.slice(0, 4)) - Number(month.slice(0, 4))) * 12 +
  Number(day.slice(5, 7)) -
  Number(month.slice(5, 7));

type OccurrencesBetween = (startDay: string, endDay: string) => string[];

const occurrenceLookup = (
  entry: ScheduleTemplateTarget,
  ranges: readonly (readonly [string, string])[],
): OccurrencesBetween => {
  let [coveredStart, coveredEnd] = defined(ranges[0]);

  for (const [startDay, endDay] of ranges) {
    if (startDay < coveredStart) {
      coveredStart = startDay;
    }

    if (endDay > coveredEnd) {
      coveredEnd = endDay;
    }
  }

  const dates = getOccurrencesBetween(entry.dateConditions, coveredStart, coveredEnd);

  return (startDay, endDay) =>
    startDay < coveredStart || endDay > coveredEnd
      ? getOccurrencesBetween(entry.dateConditions, startDay, endDay)
      : dates.slice(firstIndexFrom(dates, startDay), firstIndexFrom(dates, endDay));
};

const settledOccurrences = (
  entry: ScheduleTemplateTarget,
  transactions: readonly Pick<ScheduledTransaction, "date" | "schedule">[],
  rangeStart: string,
  rangeEnd: string,
  occurrencesBetween: OccurrencesBetween,
): Set<string> => {
  const settled = new Set<string>();
  const linked = transactions.filter((transaction) => transaction.schedule === entry.scheduleId);

  if (linked.length === 0) {
    return settled;
  }

  const nearby = occurrencesBetween(linkedSearchStart(rangeStart), linkedSearchEnd(rangeEnd));

  if (nearby.length === 0) {
    return settled;
  }

  for (const transaction of linked) {
    const low = firstIndexFrom(nearby, transaction.date);

    const distanceTo = (index: number) =>
      Math.abs(months.differenceInCalendarDays(transaction.date, defined(nearby[index])));

    const nearest =
      low === nearby.length || (low > 0 && distanceTo(low - 1) < distanceTo(low))
        ? defined(nearby[low - 1])
        : defined(nearby[low]);

    if (nearest >= rangeStart && nearest < rangeEnd) {
      settled.add(nearest);
    }
  }

  return settled;
};

const earliestDate = (dates: readonly (string | null)[]): string | null => {
  let earliest: string | null = null;

  for (const date of dates) {
    if (date === null) {
      return null;
    }

    if (earliest === null || date < earliest) {
      earliest = date;
    }
  }

  return earliest === "" ? null : earliest;
};

const completedCutoffs = (
  completed: readonly ScheduleTemplateTarget[],
  category: string,
  store: ScheduleStore,
): ReadonlyMap<string, string> => {
  const cutoffs = new Map<string, string>();

  if (completed.length === 0) {
    return cutoffs;
  }

  const query = { category, schedules: completed.map((entry) => entry.scheduleId) };
  const after = earliestDate(completed.map((entry) => entry.storedNextDate));

  for (const entry of completed) {
    cutoffs.set(entry.scheduleId, entry.storedNextDate ?? "");
  }

  for (const { schedule, date } of store.transactions(
    after === null ? query : { ...query, after },
  )) {
    const cutoff = schedule === null ? undefined : cutoffs.get(schedule);

    if (schedule !== null && cutoff !== undefined && date > cutoff) {
      cutoffs.set(schedule, date);
    }
  }

  return cutoffs;
};

const addToMonth = (monthlyOutflow: number[], monthIndex: number, amount: number) => {
  if (monthIndex >= 0 && monthIndex < FORECAST_MONTHS) {
    monthlyOutflow[monthIndex] = defined(monthlyOutflow[monthIndex]) + amount;
  }
};

interface OutflowWindow {
  readonly currentMonth: string;
  readonly currentMonthStart: string;
  readonly start: string;
  readonly end: string;
  readonly budgetMonthEnd: string;
  readonly postedEnd: string;
  readonly isBudgetingAhead: boolean;
}

interface OutflowPayments {
  readonly linkedAnywhereBefore: readonly ScheduledTransaction[];
  readonly linkedBefore: readonly ScheduledTransaction[];
  readonly posted: readonly ScheduledTransaction[];
}

type OccurrencesOf = (
  entry: ScheduleTemplateTarget,
  startDay: string,
  endDay: string,
) => readonly string[];

const occurrenceSearch = (
  entries: readonly ScheduleTemplateTarget[],
  window: OutflowWindow,
  payments: OutflowPayments,
  cutoffs: ReadonlyMap<string, string>,
) => {
  const linkedSchedules = new Set(
    [...payments.linkedAnywhereBefore, ...payments.posted].map(({ schedule }) => schedule),
  );

  const lookups = new Map<ScheduleTemplateTarget, OccurrencesBetween>();

  for (const entry of entries) {
    const ranges: (readonly [string, string])[] = [[window.start, window.end]];

    if (window.isBudgetingAhead) {
      ranges.push([window.currentMonthStart, window.start]);
    }

    if (linkedSchedules.has(entry.scheduleId)) {
      ranges.push([linkedSearchStart(window.start), linkedSearchEnd(window.budgetMonthEnd)]);

      if (window.isBudgetingAhead) {
        ranges.push([linkedSearchStart(window.currentMonthStart), linkedSearchEnd(window.start)]);
      }
    }

    lookups.set(entry, occurrenceLookup(entry, ranges));
  }

  const occurrencesOf: OccurrencesOf = (entry, startDay, endDay) => {
    const dates = defined(lookups.get(entry))(startDay, endDay);
    const cutoff = cutoffs.get(entry.scheduleId);

    return cutoff === undefined ? dates : dates.filter((date) => date <= cutoff);
  };

  const settledIn = (
    entry: ScheduleTemplateTarget,
    transactions: readonly ScheduledTransaction[],
    startDay: string,
    endDay: string,
  ) => settledOccurrences(entry, transactions, startDay, endDay, defined(lookups.get(entry)));

  return { occurrencesOf, settledIn };
};

type OccurrenceSearch = ReturnType<typeof occurrenceSearch>;

const pendingBeforeWindow = (
  entry: ScheduleTemplateTarget,
  { currentMonthStart, start }: OutflowWindow,
  { linkedAnywhereBefore, linkedBefore }: OutflowPayments,
  { occurrencesOf, settledIn }: OccurrenceSearch,
): number => {
  const paidAnywhere = settledIn(entry, linkedAnywhereBefore, currentMonthStart, start);
  const settledHere = settledIn(entry, linkedBefore, currentMonthStart, start);

  const pending = occurrencesOf(entry, currentMonthStart, start).filter(
    (date) =>
      !settledHere.has(date) &&
      ((entry.storedNextDate !== null && date >= entry.storedNextDate) || paidAnywhere.has(date)),
  );

  return pending.length * entry.perOccurrenceAmount;
};

const spreadOccurrences = (
  entry: ScheduleTemplateTarget,
  window: OutflowWindow,
  payments: OutflowPayments,
  { occurrencesOf, settledIn }: OccurrenceSearch,
  monthlyOutflow: number[],
): number => {
  const { currentMonth, start, end, budgetMonthEnd, postedEnd, isBudgetingAhead } = window;
  const settledEarly = settledIn(entry, payments.linkedBefore, start, budgetMonthEnd);

  const paidThisMonth = isBudgetingAhead
    ? 0
    : [...settledIn(entry, payments.posted, start, budgetMonthEnd)].filter(
        (date) => !settledEarly.has(date),
      ).length;

  let indexInBudgetMonth = 0;
  let dueByToday = 0;

  for (const occurrenceDate of occurrencesOf(entry, start, end)) {
    if (settledEarly.has(occurrenceDate)) {
      continue;
    }

    const monthIndex = monthsBetween(currentMonth, occurrenceDate);

    const isElapsed =
      !isBudgetingAhead &&
      monthIndex === 0 &&
      (occurrenceDate < postedEnd || indexInBudgetMonth < paidThisMonth);

    if (monthIndex === 0) {
      indexInBudgetMonth += 1;
    }

    if (isElapsed) {
      dueByToday += entry.perOccurrenceAmount;
    } else {
      addToMonth(monthlyOutflow, monthIndex, entry.perOccurrenceAmount);
    }
  }

  return dueByToday;
};

const spentByToday = (
  posted: readonly ScheduledTransaction[],
  fullEntries: readonly ScheduleTemplateTarget[],
  sign: number,
): number => {
  const fullSchedules = new Set(fullEntries.map((entry) => entry.scheduleId));

  return sumOf(
    posted.map(({ schedule, amount }) =>
      schedule !== null && fullSchedules.has(schedule) ? 0 : sign * amount,
    ),
  );
};

const outflowWindow = (currentMonth: string, today: string): OutflowWindow => {
  const start = months.firstDayOfMonth(currentMonth);
  const currentMonthStart = months.firstDayOfMonth(today);
  const tomorrow = months.addDays(today, 1);
  const budgetMonthEnd = months.firstDayOfMonth(months.addMonths(currentMonth, 1));

  return {
    currentMonth,
    currentMonthStart,
    start,
    end: `${months.addMonths(currentMonth, FORECAST_MONTHS)}-01`,
    budgetMonthEnd,
    postedEnd: tomorrow < budgetMonthEnd ? tomorrow : budgetMonthEnd,
    isBudgetingAhead: start > currentMonthStart,
  };
};

export const buildMonthlyOutflow = (
  smoothEntries: readonly ScheduleTemplateTarget[],
  currentMonth: string,
  category: TemplateCategory,
  env: TemplateEnv,
  fullEntries: readonly ScheduleTemplateTarget[] = [],
): number[] => {
  const store = env.schedules;
  const reservedEntries = [...smoothEntries, ...fullEntries];
  const monthlyOutflow = Array.from({ length: FORECAST_MONTHS }, () => 0);
  const window = outflowWindow(currentMonth, env.today);
  const { start, end, postedEnd, isBudgetingAhead } = window;
  const sign = category.isIncome ? 1 : -1;

  const cutoffs = completedCutoffs(
    smoothEntries.filter((entry) => entry.completed),
    category.id,
    store,
  );

  const linkedAnywhereBefore = store.transactions({
    schedules: reservedEntries.map((entry) => entry.scheduleId),
    from: linkedSearchStart(start),
    before: start,
  });

  const payments: OutflowPayments = {
    linkedAnywhereBefore,
    linkedBefore: linkedAnywhereBefore.filter(
      (transaction) => transaction.category === category.id,
    ),
    posted: isBudgetingAhead
      ? []
      : store.transactions({ category: category.id, from: start, before: postedEnd }),
  };

  const search = occurrenceSearch(reservedEntries, window, payments, cutoffs);

  if (isBudgetingAhead) {
    for (const entry of reservedEntries) {
      addToMonth(monthlyOutflow, 0, pendingBeforeWindow(entry, window, payments, search));
    }
  }

  let dueByToday = 0;

  for (const entry of smoothEntries) {
    dueByToday += spreadOccurrences(entry, window, payments, search, monthlyOutflow);
  }

  if (!isBudgetingAhead) {
    const spent = spentByToday(payments.posted, fullEntries, sign);
    addToMonth(monthlyOutflow, 0, Math.max(dueByToday, spent));
  }

  for (const transaction of store.transactions({
    category: category.id,
    unlinked: true,
    from: isBudgetingAhead ? start : months.addDays(env.today, 1),
    before: end,
  })) {
    addToMonth(
      monthlyOutflow,
      monthsBetween(currentMonth, transaction.date),
      sign * transaction.amount,
    );
  }

  return monthlyOutflow;
};

const DAYS_PER_YEAR = 365.25;

const getMonthlyRate = (entry: ScheduleTemplateTarget) => {
  if (!entry.repeat || entry.completed) {
    return 0;
  }

  const interval = entry.targetInterval;

  if (entry.targetFrequency === "daily") {
    return (entry.perOccurrenceAmount * DAYS_PER_YEAR) / 12 / interval;
  }

  if (entry.targetFrequency === "weekly") {
    return (entry.perOccurrenceAmount * DAYS_PER_YEAR) / 7 / 12 / interval;
  }

  const span = 12 * interval;
  const from = months.addMonths(entry.nextDateString, 1);

  const occurrences = getOccurrencesBetween(
    entry.dateConditions,
    `${from}-01`,
    `${months.addMonths(from, span)}-01`,
  ).length;

  return (entry.perOccurrenceAmount * occurrences) / span;
};

const solveForecast = (
  startingBalance: number,
  monthlyOutflow: readonly number[],
  steadyRate: number,
): { contribution: number; catchUpEnd: number } => {
  const count = monthlyOutflow.length;
  const cumsum: number[] = [];
  let total = 0;

  for (const outflow of monthlyOutflow) {
    total += outflow;
    cumsum.push(total);
  }

  const ahead = cumsum.map((sum, i) => sum - steadyRate * (i + 1));
  const requiredBalance = Math.max(0, ...ahead);
  const surplus = startingBalance - requiredBalance;

  const best = {
    contribution: surplus > 0 ? Math.max(0, steadyRate - surplus) : Infinity,
    catchUpEnd: 0,
  };

  const neededAfter = Array.from({ length: count }, () => 0);
  let laterAhead = -Infinity;

  for (let i = count - 1; i >= 0; i -= 1) {
    neededAfter[i] = Math.max(0, laterAhead - defined(ahead[i]));
    laterAhead = Math.max(laterAhead, defined(ahead[i]));
  }

  const fallback = { contribution: Infinity, catchUpEnd: 0 };
  let coversSoFar = 0;

  for (let k = 0; k < count; k += 1) {
    coversSoFar = Math.max(
      coversSoFar,
      Math.ceil((defined(cumsum[k]) - startingBalance) / (k + 1)),
    );

    const contribution = Math.max(
      coversSoFar,
      Math.ceil((defined(cumsum[k]) + defined(neededAfter[k]) - startingBalance) / (k + 1)),
    );

    const option = defined(monthlyOutflow[k]) >= steadyRate ? best : fallback;

    if (contribution < option.contribution) {
      option.contribution = contribution;
      option.catchUpEnd = k;
    }
  }

  return best.contribution < Infinity ? best : fallback;
};

export const solveMonthlyContribution = (
  startingBalance: number,
  monthlyOutflow: readonly number[],
  steadyRate: number,
): number => solveForecast(startingBalance, monthlyOutflow, steadyRate).contribution;

export interface ScheduleForecast {
  readonly toBudget: number;
  readonly perScheduleMonthly: Map<ScheduleTemplate, number>;
}

export const runScheduleForecast = (
  templateLines: readonly Template[],
  currentMonth: string,
  balance: number,
  toBudget: number,
  category: TemplateCategory,
  env: TemplateEnv,
): ScheduleForecast => {
  const scheduleTemplates = templateLines.filter(
    (template): template is ScheduleTemplate => template.type === "schedule",
  );

  const { t } = createScheduleList(scheduleTemplates, currentMonth, category, env);

  const fullEntries = t.filter(
    (entry) => (env.isTracking || entry.full) && !entry.isPastDue && !entry.completed,
  );

  const smoothEntries = env.isTracking ? [] : t.filter((entry) => !entry.full || entry.completed);

  const perScheduleMonthly = new Map<ScheduleTemplate, number>();

  const addMonthly = (template: ScheduleTemplate, amount: number) => {
    perScheduleMonthly.set(template, (perScheduleMonthly.get(template) ?? 0) + amount);
  };

  let fullContribution = 0;

  for (const entry of fullEntries) {
    const contribution = entry.numMonths === 0 ? entry.target : 0;
    addMonthly(entry.template, contribution);
    fullContribution += contribution;
  }

  if (smoothEntries.length === 0) {
    return { toBudget: toBudget + fullContribution, perScheduleMonthly };
  }

  const monthlyOutflow = buildMonthlyOutflow(
    smoothEntries,
    currentMonth,
    category,
    env,
    fullEntries,
  );

  const steadyRate = Math.max(0, Math.ceil(sumOf(smoothEntries.map(getMonthlyRate))));

  const { contribution: candidate, catchUpEnd } = solveForecast(
    balance,
    monthlyOutflow,
    steadyRate,
  );

  const upcoming = smoothEntries.filter((entry) => !entry.isPastDue && !entry.completed);
  const splitEntries = upcoming.length > 0 ? upcoming : smoothEntries;
  const weights = splitEntries.map(getMonthlyRate);
  const totalMonthlyWeight = sumOf(weights);
  const catchUp = candidate - totalMonthlyWeight;
  const catchUpMonths = catchUpEnd + 1;
  const catchUpEndDay = months.firstDayOfMonth(months.addMonths(currentMonth, catchUpMonths));

  const shortfalls = splitEntries.map((entry, i) =>
    catchUp > 0
      ? Math.max(
          0,
          getOccurrencesBetween(
            entry.dateConditions,
            months.firstDayOfMonth(currentMonth),
            catchUpEndDay,
          ).length *
            entry.perOccurrenceAmount -
            defined(weights[i]) * catchUpMonths,
        )
      : 0,
  );

  const totalShortfall = sumOf(shortfalls);

  const shareOf = (i: number) => {
    const weight = defined(weights[i]);

    if (totalShortfall > 0) {
      return Math.round(weight + (catchUp * defined(shortfalls[i])) / totalShortfall);
    }

    return totalMonthlyWeight === 0
      ? Math.round(candidate / splitEntries.length)
      : Math.round((weight / totalMonthlyWeight) * candidate) || 0;
  };

  for (const [i, entry] of splitEntries.entries()) {
    addMonthly(entry.template, shareOf(i));
  }

  return { toBudget: toBudget + fullContribution + candidate, perScheduleMonthly };
};
