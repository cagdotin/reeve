import type { AccountScope, PlacementScope, ReportType } from "./catalog/reports.ts";

import { DateTime, Predicate } from "effect";

export const BUDGET_TYPES = ["envelope", "tracking"] as const;

export type BudgetTypeName = (typeof BUDGET_TYPES)[number];

export const SCOPED_REPORTS: ReadonlySet<ReportType> = new Set([
  "net-worth",
  "cash-flow",
  "spending",
  "summary",
  "calendar",
  "custom",
  "balance-forecast",
  "age-of-money",
]);

export const followsScope = (definition: {
  readonly type: ReportType;
  readonly settings: object;
}): boolean =>
  SCOPED_REPORTS.has(definition.type) &&
  !(definition.type === "custom" && "balanceType" in definition.settings
    ? definition.settings.balanceType === "Budgeted"
    : false);

export const ALL_ACCOUNTS: AccountScope = { mode: "all" };

export const effectiveScope = (sources: {
  readonly explored?: AccountScope | undefined;
  readonly placement?: PlacementScope["accounts"] | undefined;
  readonly host?: AccountScope | undefined;
  readonly saved?: AccountScope | undefined;
}): AccountScope =>
  sources.explored ??
  (sources.placement?.mode === "fixed" ? sources.placement.value : undefined) ??
  sources.host ??
  sources.saved ??
  ALL_ACCOUNTS;

export const pageScope = (scope: string): AccountScope =>
  scope === "all" || scope === "budgeted" || scope === "offbudget"
    ? { mode: scope }
    : { mode: "selected", ids: [scope] };

export const sameScope = (a: AccountScope, b: AccountScope): boolean =>
  a.mode === b.mode &&
  (a.mode !== "selected" ||
    (b.mode === "selected" &&
      a.ids.length === b.ids.length &&
      a.ids.every((id) => b.ids.includes(id))));

const DAY = /^(?<year>\d{4})-(?<month>\d{2})-(?<day>\d{2})$/u;

const isLeapYear = (year: number): boolean =>
  (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;

const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const;

const monthLength = (year: number, month: number): number =>
  month === 2 && isLeapYear(year) ? 29 : (MONTH_DAYS[month - 1] ?? 0);

interface CivilDay {
  readonly year: number;
  readonly month: number;
  readonly day: number;
}

const DAYS_PER_ERA = 146_097;

const EPOCH_SHIFT = 719_468;

const daysFromCivil = ({ year, month, day }: CivilDay): number => {
  const shifted = month <= 2 ? year - 1 : year;
  const era = Math.floor(shifted / 400);
  const yearOfEra = shifted - era * 400;
  const dayOfYear = Math.floor((153 * (month > 2 ? month - 3 : month + 9) + 2) / 5) + day - 1;

  const dayOfEra =
    yearOfEra * 365 + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100) + dayOfYear;

  return era * DAYS_PER_ERA + dayOfEra - EPOCH_SHIFT;
};

const civilFromDays = (days: number): CivilDay => {
  const shifted = days + EPOCH_SHIFT;
  const era = Math.floor(shifted / DAYS_PER_ERA);
  const dayOfEra = shifted - era * DAYS_PER_ERA;

  const yearOfEra = Math.floor(
    (dayOfEra -
      Math.floor(dayOfEra / 1460) +
      Math.floor(dayOfEra / 36_524) -
      Math.floor(dayOfEra / 146_096)) /
      365,
  );

  const dayOfYear =
    dayOfEra - (365 * yearOfEra + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100));

  const monthIndex = Math.floor((5 * dayOfYear + 2) / 153);
  const month = monthIndex < 10 ? monthIndex + 3 : monthIndex - 9;

  return {
    year: yearOfEra + era * 400 + (month <= 2 ? 1 : 0),
    month,
    day: dayOfYear - Math.floor((153 * monthIndex + 2) / 5) + 1,
  };
};

export const isCalendarDay = (value: string): boolean => {
  const groups = DAY.exec(value)?.groups;

  if (groups === undefined) {
    return false;
  }

  const [year, month, day] = [Number(groups.year), Number(groups.month), Number(groups.day)];

  return month >= 1 && month <= 12 && day >= 1 && day <= monthLength(year, month);
};

export const dayToInt = (day: string): number => Number(day.replaceAll("-", ""));

export const intToDay = (value: number): string => {
  const text = String(value);

  return `${text.slice(0, 4)}-${text.slice(4, 6)}-${text.slice(6, 8)}`;
};

export const monthToInt = (month: string): number => Number(month.replace("-", ""));

export const intToMonth = (value: number): string => {
  const text = String(value);

  return `${text.slice(0, 4)}-${text.slice(4, 6)}`;
};

export const monthOf = (day: string): string => day.slice(0, 7);

const pad = (value: number, width = 2) => String(value).padStart(width, "0");

const currentDate = (): Date => DateTime.toDate(DateTime.nowUnsafe());

export const today = (now: Date = currentDate()): string =>
  `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;

export const currentMonth = (now: Date = currentDate()): string => monthOf(today(now));

export const addMonths = (month: string, count: number): string => {
  const [year, index] = [Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1 + count];
  const total = year * 12 + index;

  return `${pad(Math.floor(total / 12), 4)}-${pad((total % 12) + 1)}`;
};

export const prevMonth = (month: string): string => addMonths(month, -1);

export const nextMonth = (month: string): string => addMonths(month, 1);

export const monthRange = (start: string, end: string): string[] => {
  const months: string[] = [];

  for (let month = start; month <= end; month = nextMonth(month)) {
    months.push(month);
  }

  return months;
};

export const daysInMonth = (month: string): number =>
  monthLength(Number(month.slice(0, 4)), Number(month.slice(5, 7)));

export const firstDay = (month: string): string => `${month}-01`;

export const lastDay = (month: string): string => `${month}-${pad(daysInMonth(month))}`;

const dayNumber = (day: string): number =>
  daysFromCivil({
    year: Number(day.slice(0, 4)),
    month: Number(day.slice(5, 7)),
    day: Number(day.slice(8, 10)),
  });

const fromDayNumber = (days: number): string => {
  const { year, month, day } = civilFromDays(days);

  return `${pad(year, 4)}-${pad(month)}-${pad(day)}`;
};

export const addDays = (day: string, count: number): string =>
  fromDayNumber(dayNumber(day) + count);

const EPOCH_WEEKDAY = 4;

export const weekday = (day: string): number => (((dayNumber(day) + EPOCH_WEEKDAY) % 7) + 7) % 7;

export const daysBetween = (from: string, to: string): number => dayNumber(to) - dayNumber(from);

export interface MonthSpan {
  readonly start: string;
  readonly end: string;
}

export const budgetRange = (
  earliest: string,
  latest: string,
  latestAllocated: string | null,
): MonthSpan => {
  const first = earliest > latest ? latest : earliest;
  const start = addMonths(first, -3);
  let end = addMonths(latest, 12);

  if (latestAllocated !== null) {
    const planned = addMonths(latestAllocated, 3);
    const cap = addMonths(latest, 60);

    if (planned > end) {
      end = planned < cap ? planned : cap;
    }
  }

  return { start, end };
};

export type NumberFormatName =
  | "comma-dot"
  | "dot-comma"
  | "space-comma"
  | "apostrophe-dot"
  | "comma-dot-in";

const SEPARATORS: Record<NumberFormatName, { readonly group: string; readonly decimal: string }> = {
  "comma-dot": { group: ",", decimal: "." },
  "dot-comma": { group: ".", decimal: "," },
  "space-comma": { group: " ", decimal: "," },
  "apostrophe-dot": { group: "’", decimal: "." },
  "comma-dot-in": { group: ",", decimal: "." },
};

export interface MoneyFormat {
  readonly numberFormat: NumberFormatName;
  readonly hideFraction: boolean;
}

export const DEFAULT_MONEY_FORMAT: MoneyFormat = { numberFormat: "comma-dot", hideFraction: false };

const groupDigits = (digits: string, group: string, indian: boolean) => {
  if (!indian) {
    return digits.replaceAll(/\B(?=(?:\d{3})+(?!\d))/gu, group);
  }

  const last = digits.slice(-3);
  const rest = digits.slice(0, -3);

  return rest === ""
    ? last
    : `${rest.replaceAll(/\B(?=(?:\d{2})+(?!\d))/gu, group)}${group}${last}`;
};

export const formatAmount = (
  amount: number,
  format: MoneyFormat = DEFAULT_MONEY_FORMAT,
): string => {
  const { group, decimal } = SEPARATORS[format.numberFormat];
  const negative = amount < 0;
  const absolute = Math.abs(amount);
  const units = format.hideFraction ? Math.round(absolute / 100) : Math.floor(absolute / 100);
  const whole = groupDigits(String(units), group, format.numberFormat === "comma-dot-in");
  const text = format.hideFraction ? whole : `${whole}${decimal}${pad(absolute % 100)}`;

  return negative ? `-${text}` : text;
};

export const parseAmount = (
  text: string,
  format: MoneyFormat = DEFAULT_MONEY_FORMAT,
): number | null => {
  const { group, decimal } = SEPARATORS[format.numberFormat];
  let normalized = text.trim().replaceAll(" ", "").replaceAll(" ", "");

  if (normalized === "") {
    return null;
  }

  if (group !== " ") {
    normalized = normalized.replaceAll(group, "");
  }

  if (decimal !== ".") {
    normalized = normalized.replaceAll(decimal, ".");
  }

  const value = evaluateArithmetic(normalized);

  return value === null || !Number.isFinite(value) ? null : Math.round(value * 100);
};

export const evaluateArithmetic = (text: string): number | null => {
  let position = 0;
  const peek = () => text[position];

  const expression = (): number | null => {
    let left = term();

    while (left !== null && (peek() === "+" || peek() === "-")) {
      const op = text[position];
      position += 1;
      const right = term();

      if (right === null) {
        return null;
      }

      left = op === "+" ? left + right : left - right;
    }

    return left;
  };

  const term = (): number | null => {
    let left = factor();

    while (left !== null && (peek() === "*" || peek() === "/")) {
      const op = text[position];
      position += 1;
      const right = factor();

      if (right === null) {
        return null;
      }

      left = op === "*" ? left * right : left / right;
    }

    return left;
  };

  const factor = (): number | null => {
    if (peek() === "-") {
      position += 1;
      const value = factor();

      return value === null ? null : -value;
    }

    if (peek() === "+") {
      position += 1;

      return factor();
    }

    if (peek() === "(") {
      position += 1;
      const value = expression();

      if (peek() !== ")") {
        return null;
      }

      position += 1;

      return value;
    }

    const match = /^\d*\.?\d+|^\d+\.?/u.exec(text.slice(position));

    if (match === null) {
      return null;
    }

    position += match[0].length;

    return Number(match[0]);
  };

  const value = expression();

  return position === text.length ? value : null;
};

export interface BudgetCategoryInput {
  readonly id: string;
  readonly isIncome: boolean;
}

export interface BudgetGroupInput {
  readonly id: string;
  readonly isIncome: boolean;
  readonly categories: readonly BudgetCategoryInput[];
}

export interface BudgetInputs {
  readonly type: BudgetTypeName;
  readonly months: readonly string[];
  readonly groups: readonly BudgetGroupInput[];
  readonly activity: (month: string, category: string) => number;
  readonly otherIncome: (month: string) => number;
  readonly budgeted: (month: string, category: string) => number;
  readonly carryover: (month: string, category: string) => boolean;
  readonly hold: (month: string) => number;
}

export interface CategoryMonthResult {
  readonly id: string;
  readonly budgeted: number;
  readonly spent: number;
  readonly balance: number;
  readonly carryover: boolean;
}

export interface GroupMonthResult {
  readonly id: string;
  readonly budgeted: number;
  readonly spent: number;
  readonly balance: number;
}

export type BudgetSummaryResult =
  | {
      readonly type: "envelope";
      readonly income: number;
      readonly fromLastMonth: number;
      readonly lastMonthOverspent: number;
      readonly totalBudgeted: number;
      readonly hold: number;
      readonly toBudget: number;
      readonly totalSpent: number;
      readonly totalBalance: number;
    }
  | {
      readonly type: "tracking";
      readonly budgetedIncome: number;
      readonly income: number;
      readonly budgetedExpenses: number;
      readonly spent: number;
      readonly budgetedSaved: number;
      readonly saved: number;
    };

export interface MonthResult {
  readonly month: string;
  readonly categories: readonly CategoryMonthResult[];
  readonly groups: readonly GroupMonthResult[];
  readonly summary: BudgetSummaryResult;
}

const sum = (values: Iterable<number>) => {
  let total = 0;

  for (const value of values) {
    total += value;
  }

  return total;
};

interface CarriedMonth {
  readonly month: string | null;
  readonly balances: ReadonlyMap<string, number>;
  readonly toBudget: number;
  readonly held: number;
}

export const computeBudget = (inputs: BudgetInputs): readonly MonthResult[] => {
  const categories = inputs.groups.flatMap((group) => group.categories);
  const expenses = categories.filter((category) => !category.isIncome);
  const incomes = categories.filter((category) => category.isIncome);
  const results: MonthResult[] = [];

  let previous: CarriedMonth = { month: null, balances: new Map(), toBudget: 0, held: 0 };

  for (const month of inputs.months) {
    const last = previous;
    const prevBalance = (id: string) => last.balances.get(id) ?? 0;

    const prevCarry = (id: string) =>
      last.month === null ? false : inputs.carryover(last.month, id);

    const rows = new Map<string, CategoryMonthResult>();

    const rowOf = (id: string): CategoryMonthResult => {
      const row = rows.get(id);

      if (row === undefined) {
        throw new RangeError(`No budget row for category ${id}`);
      }

      return row;
    };

    for (const category of categories) {
      const spent = inputs.activity(month, category.id);
      const carryover = inputs.carryover(month, category.id);

      if (inputs.type === "envelope") {
        if (category.isIncome) {
          rows.set(category.id, { id: category.id, budgeted: 0, spent, balance: spent, carryover });
          continue;
        }

        const budgeted = inputs.budgeted(month, category.id);

        const carried = prevCarry(category.id)
          ? prevBalance(category.id)
          : Math.max(0, prevBalance(category.id));

        rows.set(category.id, {
          id: category.id,
          budgeted,
          spent,
          balance: budgeted + spent + carried,
          carryover,
        });
      } else {
        const budgeted = inputs.budgeted(month, category.id);
        const carried = prevCarry(category.id) ? prevBalance(category.id) : 0;
        const balance = category.isIncome ? budgeted - spent + carried : budgeted + spent + carried;
        rows.set(category.id, { id: category.id, budgeted, spent, balance, carryover });
      }
    }

    const groups = inputs.groups.map((group) => {
      const own = group.categories.map((category) => rowOf(category.id));

      return {
        id: group.id,
        budgeted: sum(own.map((row) => row.budgeted)),
        spent: sum(own.map((row) => row.spent)),
        balance: sum(own.map((row) => row.balance)),
      };
    });

    const expenseRows = expenses.map((category) => rowOf(category.id));
    const incomeRows = incomes.map((category) => rowOf(category.id));
    const categoryIncome = sum(incomeRows.map((row) => row.spent));
    const income = categoryIncome + inputs.otherIncome(month);
    const totalSpent = sum(expenseRows.map((row) => row.spent));
    let summary: BudgetSummaryResult;
    let toBudget = 0;
    let held = 0;

    if (inputs.type === "envelope") {
      const fromLastMonth = previous.toBudget + previous.held;

      const lastMonthOverspent = sum(
        expenses.map((category) =>
          prevCarry(category.id) ? 0 : Math.min(0, prevBalance(category.id)),
        ),
      );

      const totalBudgeted = -sum(expenseRows.map((row) => row.budgeted));
      const autoHold = sum(incomeRows.filter((row) => row.carryover).map((row) => row.spent));
      const manualHold = inputs.hold(month);
      held = manualHold === 0 ? autoHold : manualHold;
      toBudget = income + fromLastMonth + lastMonthOverspent + totalBudgeted - held;
      summary = {
        type: "envelope",
        income,
        fromLastMonth,
        lastMonthOverspent,
        totalBudgeted,
        hold: held,
        toBudget,
        totalSpent,
        totalBalance: sum(expenseRows.map((row) => row.balance)),
      };
    } else {
      const budgetedIncome = sum(incomeRows.map((row) => row.budgeted));
      const budgetedExpenses = sum(expenseRows.map((row) => row.budgeted));
      summary = {
        type: "tracking",
        budgetedIncome,
        income,
        budgetedExpenses,
        spent: totalSpent,
        budgetedSaved: budgetedIncome - budgetedExpenses,
        saved: income + totalSpent,
      };
    }

    results.push({ month, categories: [...rows.values()], groups, summary });
    previous = {
      month,
      balances: new Map([...rows].map(([id, row]) => [id, row.balance])),
      toBudget,
      held,
    };
  }

  return results;
};

interface TreeNode {
  readonly id: string;
  readonly parentId: string | null;
}

export const categoryLevels = (categories: readonly TreeNode[]): Map<string, number> => {
  const parents = new Map(categories.map((category) => [category.id, category.parentId]));
  const levels = new Map<string, number>();

  const level = (id: string): number => {
    const known = levels.get(id);

    if (known !== undefined) {
      return known;
    }

    const parent = parents.get(id);

    const value =
      parent === undefined || parent === null || !parents.has(parent) ? 0 : level(parent) + 1;

    levels.set(id, value);

    return value;
  };

  for (const category of categories) {
    level(category.id);
  }

  return levels;
};

export const hiddenCategories = (
  categories: readonly (TreeNode & { readonly hidden: boolean })[],
): Set<string> => {
  const byId = new Map(categories.map((category) => [category.id, category]));
  const hidden = new Set<string>();

  for (const category of categories) {
    for (let at: (typeof categories)[number] | undefined = category; at;) {
      if (at.hidden) {
        hidden.add(category.id);
        break;
      }

      at = at.parentId === null ? undefined : byId.get(at.parentId);
    }
  }

  return hidden;
};

export const categorySubtree = (categories: readonly TreeNode[], id: string): Set<string> => {
  const children = Map.groupBy(categories, (category) => category.parentId);
  const ids = new Set<string>();

  const visit = (at: string) => {
    ids.add(at);

    for (const child of children.get(at) ?? []) {
      visit(child.id);
    }
  };

  visit(id);

  return ids;
};

export interface RolledUp {
  readonly budgeted: number;
  readonly spent: number;
  readonly balance: number;
}

export const rollUpCategories = (
  categories: readonly { readonly id: string; readonly parentId: string | null }[],
  own: (id: string) => RolledUp | undefined,
): Map<string, RolledUp> => {
  const children = Map.groupBy(categories, (category) => category.parentId);
  const totals = new Map<string, RolledUp>();

  const visit = (id: string): RolledUp => {
    const known = totals.get(id);

    if (known !== undefined) {
      return known;
    }

    const base = own(id) ?? { budgeted: 0, spent: 0, balance: 0 };

    let total: RolledUp = { budgeted: base.budgeted, spent: base.spent, balance: base.balance };

    for (const child of children.get(id) ?? []) {
      const row = visit(child.id);

      total = {
        budgeted: total.budgeted + row.budgeted,
        spent: total.spent + row.spent,
        balance: total.balance + row.balance,
      };
    }

    totals.set(id, total);

    return total;
  };

  for (const category of categories) {
    visit(category.id);
  }

  return totals;
};

export const heldAmount = (toBudget: number, held: number, amount: number): number =>
  Math.max(0, Math.min(amount, toBudget + held));

export const isBalanced = (amounts: readonly number[]): boolean => sum(amounts) === 0;

export const tagsIn = (notes: string | null): string[] =>
  notes === null
    ? []
    : [...notes.matchAll(/(?<!#)#(?<tag>[^#\s]+)/gu)].flatMap((match) => match.groups?.tag ?? []);

export const ruleCategory = (
  actions: readonly {
    readonly op: string;
    readonly field?: string;
    readonly value?: unknown;
    readonly template?: string;
    readonly formula?: string;
    readonly splitIndex?: number;
  }[],
): string | null => {
  if (actions.some((action) => "splitIndex" in action && (action.splitIndex ?? 0) > 0)) {
    return null;
  }

  const last = actions.findLast((action) => action.op === "set" && action.field === "category");

  if (last === undefined || last.op !== "set") {
    return null;
  }

  if (last.template !== undefined || last.formula !== undefined) {
    return null;
  }

  return Predicate.isString(last.value) && last.value !== "" ? last.value : null;
};

export const accountLimits = <C extends { readonly field: string }>({
  conditions,
  conditionsOp,
}: {
  readonly conditions: readonly C[];
  readonly conditionsOp: string;
}): C[] => {
  const limits = conditions.filter((condition) => condition.field === "account");

  return conditionsOp === "and" || limits.length === conditions.length ? limits : [];
};
