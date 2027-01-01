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
  "selected",
  "selected-foreground",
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

const STYLES = {
  frame: ["card", "flat"],
  tabs: ["pill", "flat"],
  lists: ["boxes", "rows"],
  figures: ["tabular", "plain"],
  shell: ["full", "quiet"],
} as const;

type StyleChoice = keyof typeof STYLES;

export type ThemeStyle = {
  readonly [Choice in StyleChoice]?: (typeof STYLES)[Choice][number];
};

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
  readonly style?: ThemeStyle;
  readonly weights?: { readonly label?: string; readonly title?: string; readonly strong?: string };
  readonly sidebar?: { readonly width?: string; readonly inset?: string };
  readonly bar?: { readonly height?: string; readonly end?: string };
  readonly icons?: {
    readonly viewBox: string;
    readonly paths: Readonly<Record<string, string>>;
  };
}

export type ThemeScheme = "light" | "dark";

export const DEFAULT_THEME: ThemeConfig = {};

type Declared = readonly (readonly [string, string | undefined])[];

const INVISIBLE_SHADOW = "0 0 rgb(0 0 0 / 0%)";

const shadow = (value: string | undefined) => (value === "none" ? INVISIBLE_SHADOW : value);

const colorsOf = (colors: ThemeColors = {}): Declared =>
  THEME_COLORS.map((name) => [`--${name}`, colors[name]] as const);

const measuresOf = ({
  bar,
  easing,
  fonts,
  radius,
  shadows,
  sidebar,
  spacing,
  text,
  weights,
}: ThemeConfig): Declared => [
  ["--face-sans", fonts?.sans],
  ["--face-heading", fonts?.heading ?? fonts?.sans],
  ["--face-mono", fonts?.mono],
  ["--radius", radius],
  ["--spacing", spacing],
  ["--easing", easing],
  ["--font-weight-medium", weights?.label],
  ["--font-weight-semibold", weights?.title],
  ["--font-weight-bold", weights?.strong],
  ["--sidebar-width", sidebar?.width],
  ["--sidebar-inset", sidebar?.inset],
  ["--bar-height", bar?.height],
  ["--bar-end", bar?.end],
  ["--control-shadow", shadow(shadows?.control)],
  ["--popup-shadow", shadow(shadows?.popup)],
  ...THEME_TEXT_SIZES.flatMap((step) => [
    [`--size-${step}`, text?.[step]?.size] as const,
    [`--size-${step}-line`, text?.[step]?.line] as const,
  ]),
];

export const styleAttributes = ({ style = {} }: ThemeConfig) => ({
  "data-frame": style.frame ?? STYLES.frame[0],
  "data-tabs": style.tabs ?? STYLES.tabs[0],
  "data-lists": style.lists ?? STYLES.lists[0],
  "data-figures": style.figures ?? STYLES.figures[0],
});

const drawing = (viewBox: string, path: string) =>
  `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}"><path d="${path}"/></svg>`)}")`;

type Rules = readonly (readonly [string, Declared])[];

const MASKED: Declared = [
  ["background-color", "currentColor"],
  ["mask-position", "center"],
  ["mask-size", "contain"],
  ["mask-repeat", "no-repeat"],
];

const HIDDEN: Declared = [["display", "none"]];

const iconsOf = ({ icons }: ThemeConfig, root: string): Rules => {
  if (icons === undefined) {
    return [];
  }
  const drawn = Object.entries(icons.paths).map(
    ([name, path]) => [`${root} [data-icon="${name}"]`, drawing(icons.viewBox, path)] as const,
  );
  return [
    [drawn.map(([selector]) => selector).join(","), MASKED],
    [drawn.map(([selector]) => `${selector} > *`).join(","), HIDDEN],
    ...drawn.map(([selector, mask]) => [selector, [["mask-image", mask]]] as const),
  ];
};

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
  for (const [selector, declared] of [...rules, ...iconsOf(theme, root)]) {
    const rule = sheet.cssRules[sheet.insertRule(`${selector} {}`, sheet.cssRules.length)];
    if (rule instanceof CSSStyleRule) {
      paintOn(rule.style, declared);
    }
  }
  return sheet;
};
