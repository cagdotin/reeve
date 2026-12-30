import type { TimeFrameMode, TimeFrame as TimeFrameSchema } from "@reeve/contract/catalog";
import { addMonths, currentMonth, monthOf, monthRange, today } from "@reeve/contract/rules";
import { shortMonth } from "./labels.ts";

export type HeldFrame = typeof TimeFrameSchema.Type;

export type TimeFrame = Required<HeldFrame>;

export interface MonthSpan {
  readonly start: string;
  readonly end: string;
}

const SIX_MONTHS = 6;

export const liveFrame = (months = SIX_MONTHS): TimeFrame => ({
  start: addMonths(currentMonth(), -(months - 1)),
  end: currentMonth(),
  mode: "sliding-window",
});

export const frameOf = (held: HeldFrame | undefined, fallback: TimeFrame): TimeFrame => ({
  ...fallback,
  ...held,
});

const quarterOf = (month: string) => {
  const number = Number(month.slice(5, 7));

  return addMonths(month, -((number - 1) % 3));
};

const monthsBetween = (from: string, to: string) =>
  (Number(to.slice(0, 4)) - Number(from.slice(0, 4))) * 12 +
  Number(to.slice(5, 7)) -
  Number(from.slice(5, 7));

export const spanOf = ({ end, mode, start }: TimeFrame): MonthSpan => {
  const now = currentMonth();
  const from = monthOf(start);
  const to = monthOf(end);
  const year = Number(now.slice(0, 4));
  const quarter = quarterOf(now);

  return {
    static: { start: from, end: to },
    full: { start: from, end: now },
    "sliding-window": { start: addMonths(now, -monthsBetween(from, to)), end: now },
    lastMonth: { start: addMonths(now, -1), end: addMonths(now, -1) },
    lastYear: { start: `${year - 1}-01`, end: `${year - 1}-12` },
    yearToDate: { start: `${year}-01`, end: now },
    priorYearToDate: { start: `${year - 1}-01`, end: `${year - 1}-${today().slice(5, 7)}` },
    currentQuarter: { start: quarter, end: addMonths(quarter, 2) },
    previousQuarter: { start: addMonths(quarter, -3), end: addMonths(quarter, -1) },
  }[mode];
};

export const frameInput = ({ end, mode, start }: TimeFrame) => ({
  start: monthOf(start),
  end: monthOf(end),
  mode,
});

export const MODE_LABELS: Readonly<Record<TimeFrameMode, string>> = {
  "sliding-window": "Live",
  static: "Static",
  full: "All time",
  lastMonth: "Last month",
  lastYear: "Last year",
  yearToDate: "Year to date",
  priorYearToDate: "Prior year to date",
  currentQuarter: "Current quarter",
  previousQuarter: "Previous quarter",
};

export interface FramePreset {
  readonly label: string;
  readonly frame: (earliest: string) => TimeFrame;
}

export const FRAME_PRESETS: readonly FramePreset[] = [
  { label: "1 month", frame: () => liveFrame(1) },
  { label: "3 months", frame: () => liveFrame(3) },
  { label: "6 months", frame: () => liveFrame(6) },
  { label: "1 year", frame: () => liveFrame(12) },
  { label: "Year to date", frame: () => ({ ...liveFrame(1), mode: "yearToDate" }) },
  { label: "Last month", frame: () => ({ ...liveFrame(1), mode: "lastMonth" }) },
  { label: "Last year", frame: () => ({ ...liveFrame(12), mode: "lastYear" }) },
  { label: "Prior year to date", frame: () => ({ ...liveFrame(12), mode: "priorYearToDate" }) },
  { label: "Current quarter", frame: () => ({ ...liveFrame(3), mode: "currentQuarter" }) },
  { label: "Previous quarter", frame: () => ({ ...liveFrame(3), mode: "previousQuarter" }) },
  {
    label: "All time",
    frame: (earliest) => ({ start: earliest, end: currentMonth(), mode: "full" }),
  },
];

export const heldOrLive = (frame: TimeFrame): TimeFrame => ({
  ...spanOf(frame),
  mode: frame.mode === "static" ? "sliding-window" : "static",
});

export const withStart = ({ end }: MonthSpan, start: string): TimeFrame => ({
  start,
  end: start > end ? start : end,
  mode: "static",
});

export const withEnd = ({ start }: MonthSpan, end: string): TimeFrame => ({
  start: end < start ? end : start,
  end,
  mode: "static",
});

export const monthChoices = (first: string, last: string) =>
  monthRange(first, last)
    .toReversed()
    .map((month) => ({ value: month, label: shortMonth(month) }));

export const earlier = (a: string | undefined, b: string) => (a !== undefined && a < b ? a : b);

export const later = (a: string, b: string) => (a > b ? a : b);
