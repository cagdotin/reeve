import type {
  DiscoveredSchedule,
  Recurrence,
  ScheduleActivity,
  ScheduleAmount,
  ScheduleStatus,
} from "@reeve/contract/catalog";
import {
  addDays,
  addMonths,
  daysBetween,
  daysInMonth,
  firstDay,
  monthOf,
  weekday,
} from "@reeve/contract/rules";
import { Schema } from "effect";
import { chosen } from "#components/facet-values";
import type { FacetValue } from "#components/facet-values";
import type { Sort } from "#components/insights";
import {
  compareText,
  facetGroups,
  flags,
  named,
  mentions,
  passesFacets,
  sortRows,
} from "#components/rows";
import type { Facet } from "#components/rows";

type Row = ScheduleActivity;

type Format = (amount: number) => string;

export const displayName = ({ name, payee }: Pick<Row, "name" | "payee">) =>
  name ?? payee ?? "Unnamed schedule";

const URGENCY: readonly { readonly status: ScheduleStatus; readonly label: string }[] = [
  { status: "missed", label: "Missed" },
  { status: "due", label: "Due today" },
  { status: "upcoming", label: "Upcoming" },
  { status: "scheduled", label: "Later" },
  { status: "paid", label: "Paid" },
  { status: "completed", label: "Completed" },
];

export const statusLabel = (status: ScheduleStatus) =>
  URGENCY.find((each) => each.status === status)?.label ?? status;

const UNREADABLE = "Cannot be read";

const standingOf = ({ status, unreadable }: Pick<Row, "status" | "unreadable">) =>
  unreadable === undefined ? status : "unreadable";

export const standingLabel = (row: Pick<Row, "status" | "unreadable">) =>
  row.unreadable === undefined ? statusLabel(row.status) : UNREADABLE;

export const isRecurring = ({ date }: Pick<Row, "date">) => !Schema.is(Schema.String)(date);

export const canPost = ({ accountId, completed, nextDate }: Row) =>
  !completed && accountId !== null && nextDate !== null;

export const amountIsOutflow = (amount: ScheduleAmount | null): boolean => {
  if (amount === null) {
    return true;
  }
  return amount.op === "isbetween" ? amount.value.num1 + amount.value.num2 <= 0 : amount.value <= 0;
};

export const amountLabel = (amount: ScheduleAmount | null, format: Format): string => {
  if (amount === null) {
    return "";
  }
  if (amount.op === "isbetween") {
    const [one, other] = [Math.abs(amount.value.num1), Math.abs(amount.value.num2)];
    const sign = amountIsOutflow(amount) ? "" : "+";
    return `${sign}${format(Math.min(one, other))}–${format(Math.max(one, other))}`;
  }
  const sign = amount.value > 0 ? "+" : "";
  return `${amount.op === "isapprox" ? "~" : ""}${sign}${format(Math.abs(amount.value))}`;
};

const AMOUNT_MEANINGS = {
  is: "Exactly this amount",
  isapprox: "About this amount: 7.5% either side still matches",
  isbetween: "Any amount in this range matches; forecasts use the middle",
};

export const amountMeaning = (amount: ScheduleAmount | null) =>
  amount === null ? "No amount set" : AMOUNT_MEANINGS[amount.op];

export const relativeDay = (day: string, today: string): string => {
  const days = daysBetween(today, day);
  const near = new Map([
    [0, "today"],
    [1, "tomorrow"],
    [-1, "yesterday"],
  ]).get(days);
  return near ?? (days > 0 ? `in ${days} days` : `${-days} days ago`);
};

export const lastChargeTitle = (
  { amount, charges, drift, quiet }: Row,
  format: Format,
  formatDay: (day: string) => string,
): string | undefined => {
  if (drift !== null) {
    return `Charged about ${format(Math.abs(drift.actual))} since ${formatDay(drift.since)}; this schedule expects ${amountLabel(amount, format)}`;
  }
  if (quiet !== null) {
    const last =
      quiet.lastCharge === null ? "" : `; the last was on ${formatDay(quiet.lastCharge)}`;
    return `${quiet.dates} dates passed with no charge${last}`;
  }
  const last = charges.at(-1);
  return last === undefined ? undefined : formatDay(last.date);
};

type Pattern = NonNullable<Recurrence["patterns"]>[number];

const WEEKDAYS = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];

const patternDay = (month: string, { type, value }: Pattern): number | null => {
  const length = daysInMonth(month);
  if (type === "day") {
    const day = value < 0 ? length + value + 1 : value;
    return day >= 1 && day <= length ? day : null;
  }
  const offset = (WEEKDAYS.indexOf(type) - weekday(firstDay(month)) + 7) % 7;
  const count = Math.floor((length - offset - 1) / 7) + 1;
  const nth = value < 0 ? count + value + 1 : value;
  return nth >= 1 && nth <= count ? offset + 1 + (nth - 1) * 7 : null;
};

const datesIn = (month: string, start: string, patterns: readonly Pattern[]) => {
  if (patterns.length === 0) {
    return Number(start.slice(8, 10)) <= daysInMonth(month) ? 1 : 0;
  }
  const days = new Set(patterns.map((pattern) => patternDay(month, pattern)));
  days.delete(null);
  return days.size;
};

const CYCLE_YEARS = 28;

export const timesPerYear = ({
  frequency,
  interval,
  patterns = [],
  start,
}: Pick<Recurrence, "frequency" | "interval" | "start" | "patterns">): number => {
  const every = Math.max(1, interval);
  if (frequency === "daily") {
    return 365 / every;
  }
  if (frequency === "weekly") {
    return 52 / every;
  }
  const yearly = frequency === "yearly";
  const step = yearly ? 12 * every : every;
  const steps = yearly ? CYCLE_YEARS : CYCLE_YEARS * 12;
  let dates = 0;
  for (let at = 0; at < steps; at += 1) {
    dates += datesIn(addMonths(monthOf(start), at * step), start, yearly ? [] : patterns);
  }
  return dates / ((steps * step) / 12);
};

export const ScheduleSortKeySchema = Schema.Literals([
  "urgency",
  "name",
  "payee",
  "account",
  "next",
  "amount",
  "monthly",
]);

export type ScheduleSortKey = typeof ScheduleSortKeySchema.Type;

export type ScheduleSort = Sort<ScheduleSortKey>;

export const DEFAULT_SORT: ScheduleSort = { key: "urgency", descending: false };

export const DESCENDING_FIRST: ReadonlySet<ScheduleSortKey> = new Set([
  "urgency",
  "amount",
  "monthly",
]);

const CELLS: Readonly<Record<ScheduleSortKey, (row: Row) => string | number | null>> = {
  urgency: ({ status }) => URGENCY.findIndex((each) => each.status === status),
  name: displayName,
  payee: ({ payee }) => payee,
  account: ({ account }) => account,
  next: ({ nextDate }) => nextDate,
  amount: ({ expected }) => Math.abs(expected),
  monthly: ({ monthly }) => (monthly === 0 ? null : Math.abs(monthly)),
};

export const sortSchedules = (rows: readonly Row[], sort: ScheduleSort): readonly Row[] => {
  const byNext = (a: Row, b: Row) =>
    CELLS[sort.key](a) === null ? 0 : compareText(a.nextDate ?? "", b.nextDate ?? "");
  return sortRows(
    rows,
    sort,
    CELLS,
    (a, b) => byNext(a, b) || compareText(displayName(a), displayName(b)),
  );
};

interface UrgencyGroup {
  readonly status: ScheduleStatus | "unreadable";
  readonly label: string;
  readonly rows: readonly Row[];
}

export const groupByUrgency = (rows: readonly Row[]): readonly UrgencyGroup[] =>
  [{ status: "unreadable", label: UNREADABLE } as const, ...URGENCY].flatMap(
    ({ label, status }) => {
      const members = rows.filter((row) => standingOf(row) === status);
      return members.length === 0 ? [] : [{ status, label, rows: members }];
    },
  );

export const unreadableText = (rows: readonly Row[]): string =>
  rows
    .flatMap((row) =>
      row.unreadable === undefined ? [] : [`${displayName(row)}: ${row.unreadable}.`],
    )
    .join(" ");

export const netLabel = ({ rows, status }: UrgencyGroup, format: Format): string => {
  const net = rows.reduce((sum, { expected }) => sum + expected, 0);
  if (net === 0 || status === "completed") {
    return "";
  }
  return `${net > 0 ? "+" : ""}${format(Math.abs(net))}`;
};

const ENDING_DAYS = 45;

const isActive = ({ completed }: Row) => !completed;

const CheckSchema = Schema.Literals(["drift", "quiet", "uncategorized", "ending", "accountless"]);

type CheckId = typeof CheckSchema.Type;

const CHECKS: Readonly<
  Record<CheckId, { readonly label: string; readonly holds: (row: Row, today: string) => boolean }>
> = {
  drift: { label: "Charged differently", holds: ({ drift }) => drift !== null },
  quiet: { label: "Gone quiet", holds: ({ quiet }) => quiet !== null },
  uncategorized: { label: "No category", holds: ({ categoryId }) => categoryId === null },
  ending: {
    label: "Ending soon",
    holds: ({ endsOn }, today) =>
      endsOn !== null && endsOn >= today && endsOn <= addDays(today, ENDING_DAYS),
  },
  accountless: { label: "No account", holds: ({ accountId }) => accountId === null },
};

const failsCheck = (row: Row, id: CheckId, today: string) =>
  isActive(row) && CHECKS[id].holds(row, today);

const optionFor = (value: string | null, label: string | null) =>
  value === null ? [] : [{ value, label: label ?? "" }];

const facetsOn = (today: string): readonly Facet<Row>[] => [
  flags(
    "status",
    "Status",
    URGENCY.map(({ label, status }) => ({
      value: status,
      label,
      holds: (row) => row.status === status,
    })),
  ),
  flags("direction", "Direction", [
    { value: "out", label: "Going out", holds: ({ expected }) => expected < 0 },
    { value: "in", label: "Coming in", holds: ({ expected }) => expected > 0 },
  ]),
  flags(
    "check",
    "Needs attention",
    CheckSchema.literals.map((value) => ({
      value,
      label: CHECKS[value].label,
      holds: (row) => failsCheck(row, value, today),
    })),
  ),
  named("account", "Account", ({ account, accountId }) => optionFor(accountId, account)),
  named("payee", "Payee", ({ payee, payeeId }) => optionFor(payeeId, payee)),
  named("category", "Category", ({ categoryId, categoryName }) =>
    optionFor(categoryId, categoryName),
  ),
];

export const scheduleFilterGroups = (rows: readonly Row[], today: string) =>
  facetGroups(facetsOn(today), rows);

export const passesFilters = (row: Row, filters: FacetValue, today: string): boolean =>
  (isActive(row) || chosen(filters, "status") !== undefined) &&
  passesFacets(facetsOn(today), row, filters);

export const matchesSearch = (row: Row, query: string): boolean =>
  mentions([row.name, row.payee, row.account, row.categoryName, row.notes], query);

interface ScheduleCheck {
  readonly id: string;
  readonly open: string;
  readonly title: string;
  readonly count: number;
  readonly filters: FacetValue;
}

export const attentionItems = (rows: readonly Row[], today: string): readonly ScheduleCheck[] => {
  const check = (id: CheckId, open: string, title: string): ScheduleCheck => ({
    id,
    open,
    title,
    count: rows.filter((row) => failsCheck(row, id, today)).length,
    filters: { check: [id] },
  });

  return [
    {
      id: "missed",
      open: "missed",
      title: "The date passed with no transaction linked to it",
      count: rows.filter(({ status }) => status === "missed").length,
      filters: { status: ["missed"] },
    },
    check(
      "drift",
      "charged differently",
      "Recent charges settled on an amount the schedule does not expect, so new ones may stop linking to it",
    ),
    check(
      "quiet",
      "gone quiet",
      "Two or more of its dates passed with no charge from its payee on its account",
    ),
    check("uncategorized", "without a category", "Its transactions get no category from it"),
    check("ending", "ending soon", `It ends within ${ENDING_DAYS} days`),
    check("accountless", "with no account", "It cannot be posted, and forecasts leave it out"),
  ];
};

export const foundKey = ({ accountId, payeeId }: DiscoveredSchedule) =>
  `${accountId}:${payeeId ?? ""}`;

export const newCandidates = (
  found: readonly DiscoveredSchedule[],
  rows: readonly Row[],
  dismissed: readonly string[],
): readonly DiscoveredSchedule[] => {
  const scheduled = rows.filter(isActive);
  const isCovered = ({ accountId, payeeId }: DiscoveredSchedule) =>
    payeeId !== null &&
    scheduled.some(
      (row) => row.payeeId === payeeId && (row.accountId === null || row.accountId === accountId),
    );
  return found
    .filter((each) => !isCovered(each) && !dismissed.includes(foundKey(each)))
    .toSorted((a, b) => Math.abs(b.amount) - Math.abs(a.amount));
};
