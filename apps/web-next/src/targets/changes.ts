import type {
  AverageTarget,
  CopyTarget,
  PeriodicTarget,
  SimpleTarget,
  Target,
  TargetAdjustment,
  TargetCap,
} from "@reeve/contract/targets";

export type CadenceUnit = PeriodicTarget["period"];

export type FixedTarget = SimpleTarget | PeriodicTarget;

export interface Cadence {
  readonly amount: number;
  readonly unit: CadenceUnit;
  readonly every: number;
}

export const cadenceOf = (target: FixedTarget): Cadence =>
  target.type === "simple"
    ? { amount: target.monthly ?? 0, unit: "month", every: 1 }
    : { amount: target.amount, unit: target.period, every: target.every };

export const withCadence = (
  target: FixedTarget,
  change: Partial<Cadence>,
  start: string,
): FixedTarget => {
  const { amount, every, unit } = { ...cadenceOf(target), ...change };
  const { cap, priority } = target;

  return unit === "month" && every === 1
    ? { type: "simple", priority, monthly: amount, cap }
    : {
        type: "periodic",
        priority,
        amount,
        period: unit,
        every,
        starting: target.type === "periodic" ? target.starting : start,
        cap,
      };
};

export const FIRST_CAP: TargetCap = {
  amount: 50_000,
  period: "monthly",
  start: null,
  hold: false,
};

export const withCapPeriod = (
  cap: TargetCap,
  period: TargetCap["period"],
  start: string,
): TargetCap => ({ ...cap, period, start: period === "weekly" ? (cap.start ?? start) : null });

export type Direction = "none" | "up" | "down";

export interface AdjustmentForm {
  readonly direction: Direction;
  readonly size: number;
  readonly unit: TargetAdjustment["unit"];
}

const directionOf = (by: number): Direction => {
  if (by === 0) {
    return "none";
  }

  return by > 0 ? "up" : "down";
};

const FIRST_SIZE = { percent: 10, fixed: 1000 };

export const adjustmentForm = (adjustment: TargetAdjustment | null): AdjustmentForm => ({
  direction: directionOf(adjustment?.by ?? 0),
  size: Math.abs(adjustment?.by ?? 0),
  unit: adjustment?.unit ?? "percent",
});

export const withDirection = (
  form: AdjustmentForm,
  direction: Direction,
): TargetAdjustment | null => {
  if (direction === "none") {
    return null;
  }

  const size = form.size > 0 ? form.size : FIRST_SIZE[form.unit];

  return { by: direction === "up" ? size : -size, unit: form.unit };
};

export const withSize = (form: AdjustmentForm, size: number): TargetAdjustment | null =>
  form.direction === "none"
    ? null
    : { by: form.direction === "up" ? size : -size, unit: form.unit };

export const withUnit = (
  form: AdjustmentForm,
  unit: TargetAdjustment["unit"],
): TargetAdjustment | null => withSize({ ...form, unit }, FIRST_SIZE[unit]);

export const historyMonths = (target: AverageTarget | CopyTarget): number =>
  target.type === "average" ? target.months : target.monthsAgo;

export const withHistory = (
  target: AverageTarget | CopyTarget,
  type: "average" | "copy",
): Target => {
  const { priority } = target;
  const months = historyMonths(target);

  return type === "average"
    ? { type, priority, months, adjustment: null }
    : { type, priority, monthsAgo: months };
};
