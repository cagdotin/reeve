export const CHART_COLORS = [
  "[--chart-1:#262626] dark:[--chart-1:#f2f2f2]",
  "[--chart-2:#c9603f] dark:[--chart-2:#e8967b]",
  "[--chart-3:#4a5bc0] dark:[--chart-3:#7b84e0]",
  "[--chart-4:#2a8d6a] dark:[--chart-4:#6dbc98]",
  "[--chart-5:#b9791a] dark:[--chart-5:#e1b56b]",
  "[--chart-6:#b8527f] dark:[--chart-6:#d982a8]",
  "[--chart-7:#6f7a1a] dark:[--chart-7:#c3c77a]",
  "[--chart-8:#6a55b5] dark:[--chart-8:#9a8ae0]",
  "[--chart-grid:#ebebeb] dark:[--chart-grid:#1f2025]",
  "[--chart-axis:#e5e5e5] dark:[--chart-axis:#2a2b30]",
].join(" ");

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
