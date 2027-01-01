import type { ThemeConfig } from "./reeve-page.d.ts";

const color = (name: string) => `var(--semantic-color-${name})`;

const COLORS = {
  background: color("background-canvas"),
  sidebar: color("background-canvas"),
  foreground: color("text-primary"),
  card: color("background-canvas"),
  "card-foreground": color("text-primary"),
  popover: color("background-surface"),
  "popover-foreground": color("text-primary"),
  primary: color("background-fill-primary"),
  "primary-foreground": color("text-on-primary-fill"),
  secondary: color("background-fill-secondary"),
  "secondary-foreground": color("text-on-secondary-fill"),
  muted: color("background-fill-ghost-neutral-hover"),
  "muted-foreground": color("text-secondary"),
  accent: color("background-fill-ghost-neutral-active"),
  "accent-foreground": color("text-primary"),
  band: color("background-surface"),
  "row-hover": color("background-fill-ghost-neutral-hover"),
  destructive: color("background-fill-primary-negative"),
  "destructive-foreground": color("text-negative"),
  info: color("border-information"),
  "info-foreground": color("text-information"),
  success: color("border-positive"),
  "success-foreground": color("text-positive"),
  warning: color("border-warning"),
  "warning-foreground": color("text-warning"),
  border: color("border-secondary"),
  input: color("border-edge"),
  ring: color("focus-ring"),
  mark: color("text-link"),
  glass: color("background-surface"),
  "glass-edge": color("border-edge"),
  ink: color("text-primary"),
  "sync-live": color("border-positive"),
  "sync-pending": color("border-warning"),
  "chart-1": color("background-fill-data-viz-100"),
  "chart-2": color("background-fill-data-viz-200"),
  "chart-3": color("background-fill-data-viz-300"),
  "chart-4": color("background-fill-data-viz-400"),
  "chart-5": color("background-fill-data-viz-500"),
  "chart-6": color("background-fill-data-viz-600"),
  "chart-7": color("background-fill-data-viz-700"),
  "chart-8": color("background-fill-data-viz-800"),
  "chart-grid": color("border-secondary"),
  "chart-axis": color("border-secondary"),
} as const;

const PI_SWITCHES_ITS_OWN_TOKENS = { light: COLORS, dark: COLORS };

export const PI_THEME: ThemeConfig = {
  ...PI_SWITCHES_ITS_OWN_TOKENS,
  fonts: {
    sans: "var(--semantic-font-family-ui)",
    mono: "var(--semantic-font-family-code)",
  },
  text: { sm: { size: "0.875rem", line: "1.25rem" } },
  radius: "var(--semantic-dimension-radius-medium)",
  shadows: { popup: "var(--semantic-shadow-popup)", control: "none" },
};
