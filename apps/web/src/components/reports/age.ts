export const TARGET_AGE = 30;

export const ageTone = (age: number | null) => {
  if (age === null) {
    return "text-muted-foreground";
  }

  if (age >= TARGET_AGE) {
    return "text-success-foreground";
  }

  if (age >= 14) {
    return "text-warning-foreground";
  }

  return "text-destructive-foreground";
};

export const TREND = {
  up: "↑ Improving",
  down: "↓ Declining",
  stable: "→ Stable",
} as const;

export const ageText = (age: number | null) =>
  age === null ? "N/A" : `${age} ${age === 1 ? "day" : "days"}`;
