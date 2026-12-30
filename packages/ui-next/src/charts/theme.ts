export const MAX_SERIES = 8;

export const seriesColor = (slot: number) =>
  `var(--chart-${Math.max(1, Math.min(slot + 1, MAX_SERIES))})`;

export const CHROME = {
  grid: "var(--chart-grid)",
  axis: "var(--chart-axis)",
  tick: "var(--muted-foreground)",
  ink: "var(--foreground)",
  surface: "var(--background)",
  out: "var(--destructive)",
} as const;
