export const THEME_COLORS = [
  "background",
  "sidebar",
  "foreground",
  "card",
  "card-foreground",
  "popover",
  "popover-foreground",
  "primary",
  "primary-foreground",
  "secondary",
  "secondary-foreground",
  "muted",
  "muted-foreground",
  "accent",
  "accent-foreground",
  "band",
  "row-hover",
  "destructive",
  "destructive-foreground",
  "info",
  "info-foreground",
  "success",
  "success-foreground",
  "warning",
  "warning-foreground",
  "border",
  "input",
  "ring",
  "mark",
  "glass",
  "glass-edge",
  "ink",
  "sync-live",
  "sync-pending",
  "chart-1",
  "chart-2",
  "chart-3",
  "chart-4",
  "chart-5",
  "chart-6",
  "chart-7",
  "chart-8",
  "chart-grid",
  "chart-axis",
] as const;

export type ThemeColor = (typeof THEME_COLORS)[number];

export const THEME_TEXT_SIZES = ["2xs", "xs", "sm", "md", "base", "lg", "xl"] as const;

export type ThemeTextSize = (typeof THEME_TEXT_SIZES)[number];

export type ThemeColors = Readonly<Partial<Record<ThemeColor, string>>>;

interface TextSize {
  readonly size?: string;
  readonly line?: string;
}

export interface ThemeConfig {
  readonly light?: ThemeColors;
  readonly dark?: ThemeColors;
  readonly fonts?: {
    readonly sans?: string;
    readonly heading?: string;
    readonly mono?: string;
  };
  readonly text?: Readonly<Partial<Record<ThemeTextSize, TextSize>>>;
  readonly radius?: string;
  readonly spacing?: string;
  readonly easing?: string;
  readonly shadows?: { readonly popup?: string; readonly control?: string };
}

export type ThemeScheme = "light" | "dark";

export const DEFAULT_THEME: ThemeConfig = {};

type Declared = readonly (readonly [string, string | undefined])[];

const INVISIBLE_SHADOW = "0 0 rgb(0 0 0 / 0%)";

const shadow = (value: string | undefined) => (value === "none" ? INVISIBLE_SHADOW : value);

const colorsOf = (colors: ThemeColors = {}): Declared =>
  THEME_COLORS.map((name) => [`--${name}`, colors[name]] as const);

const measuresOf = ({ easing, fonts, radius, shadows, spacing, text }: ThemeConfig): Declared => [
  ["--face-sans", fonts?.sans],
  ["--face-heading", fonts?.heading ?? fonts?.sans],
  ["--face-mono", fonts?.mono],
  ["--radius", radius],
  ["--spacing", spacing],
  ["--easing", easing],
  ["--control-shadow", shadow(shadows?.control)],
  ["--popup-shadow", shadow(shadows?.popup)],
  ...THEME_TEXT_SIZES.flatMap((step) => [
    [`--size-${step}`, text?.[step]?.size] as const,
    [`--size-${step}-line`, text?.[step]?.line] as const,
  ]),
];

const paintOn = (style: CSSStyleDeclaration, declared: Declared) => {
  for (const [name, value] of declared) {
    if (value !== undefined) {
      style.setProperty(name, value);
    }
  }
};

export const themeSheet = (theme: ThemeConfig, root: string): CSSStyleSheet => {
  const sheet = new CSSStyleSheet();
  const rules = [
    [root, measuresOf(theme)],
    [`${root}:not(.dark)`, colorsOf(theme.light)],
    [`${root}.dark`, colorsOf(theme.dark)],
  ] as const;
  for (const [index, [selector, declared]] of rules.entries()) {
    sheet.insertRule(`${selector} {}`, index);
    const rule = sheet.cssRules[index];
    if (rule instanceof CSSStyleRule) {
      paintOn(rule.style, declared);
    }
  }
  return sheet;
};
