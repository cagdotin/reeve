import type { AgeOfMoneyReport } from "@reeve/contract/catalog";

export const TARGET_AGE = 30;

const LOW_AGE = 14;

export const ageTone = (age: number | null): string => {
  if (age === null) {
    return "text-muted-foreground";
  }

  if (age >= TARGET_AGE) {
    return "text-success-foreground";
  }

  return age >= LOW_AGE ? "text-warning-foreground" : "text-destructive-foreground";
};

export const TREND: Readonly<Record<AgeOfMoneyReport["trend"], string>> = {
  up: "↑ Improving",
  down: "↓ Declining",
  stable: "→ Stable",
};

export const ageText = (age: number | null): string =>
  age === null ? "N/A" : `${age} ${age === 1 ? "day" : "days"}`;

const STEPS = [
  { above: 400, step: 100 },
  { above: 200, step: 50 },
  { above: 60, step: 20 },
  { above: 0, step: 10 },
];

const HEADROOM = 1.1;

export const ageTicks = (ages: readonly number[]): readonly number[] => {
  const top = Math.max(TARGET_AGE, ...ages) * HEADROOM;
  const step = STEPS.find(({ above }) => top > above)?.step ?? TARGET_AGE;

  return Array.from({ length: Math.ceil(top / step) + 1 }, (_, index) => index * step);
};
