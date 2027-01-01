export type ThemeColor =
  | "background"
  | "sidebar"
  | "foreground"
  | "card"
  | "card-foreground"
  | "popover"
  | "popover-foreground"
  | "primary"
  | "primary-foreground"
  | "selected"
  | "selected-foreground"
  | "secondary"
  | "secondary-foreground"
  | "muted"
  | "muted-foreground"
  | "accent"
  | "accent-foreground"
  | "band"
  | "row-hover"
  | "destructive"
  | "destructive-foreground"
  | "info"
  | "info-foreground"
  | "success"
  | "success-foreground"
  | "warning"
  | "warning-foreground"
  | "border"
  | "input"
  | "ring"
  | "mark"
  | "glass"
  | "glass-edge"
  | "ink"
  | "sync-live"
  | "sync-pending"
  | "chart-1"
  | "chart-2"
  | "chart-3"
  | "chart-4"
  | "chart-5"
  | "chart-6"
  | "chart-7"
  | "chart-8"
  | "chart-grid"
  | "chart-axis";

export type ThemeTextSize = "2xs" | "xs" | "sm" | "md" | "base" | "lg" | "xl";

export interface ThemeConfig {
  readonly light?: Readonly<Partial<Record<ThemeColor, string>>>;
  readonly dark?: Readonly<Partial<Record<ThemeColor, string>>>;
  readonly fonts?: {
    readonly sans?: string;
    readonly heading?: string;
    readonly mono?: string;
  };
  readonly text?: Readonly<
    Partial<Record<ThemeTextSize, { readonly size?: string; readonly line?: string }>>
  >;
  readonly radius?: string;
  readonly spacing?: string;
  readonly easing?: string;
  readonly shadows?: { readonly popup?: string; readonly control?: string };
  readonly style?: {
    readonly frame?: "card" | "flat";
    readonly tabs?: "pill" | "flat";
    readonly lists?: "boxes" | "rows";
    readonly figures?: "tabular" | "plain";
    readonly shell?: "full" | "quiet";
  };
  readonly weights?: { readonly label?: string; readonly title?: string; readonly strong?: string };
  readonly sidebar?: { readonly width?: string; readonly inset?: string };
  readonly bar?: { readonly height?: string; readonly end?: string };
  readonly icons?: {
    readonly viewBox: string;
    readonly paths: Readonly<Record<string, string>>;
  };
}

export type ThemeScheme = "light" | "dark";

export interface ReeveView {
  readonly book: { readonly id: string; readonly name: string } | null;
  readonly href: string;
  readonly page: string;
  readonly title: string;
  readonly account: { readonly id: string; readonly name: string } | null;
  readonly selected: readonly string[];
  readonly pane: { readonly kind: string; readonly id: string | null } | null;
  readonly search: string | null;
  readonly unsaved: boolean;
}

export interface ReeveHost {
  readonly path: string;
  readonly fetch: typeof globalThis.fetch;
  readonly theme: ThemeConfig;
  readonly scheme: ThemeScheme;
  readonly onNavigate: (at: { readonly href: string; readonly replace: boolean }) => void;
  readonly onGo: (delta: number) => void;
  readonly onView: (view: ReeveView) => void;
  readonly onAsk: (ask: { readonly text: string | null }) => void;
  readonly onFoot?: (place: HTMLElement | null) => void;
}

export interface ReeveDone {
  readonly done: boolean;
  readonly why: string;
}

export interface ReeveFill {
  readonly form: string | null;
  readonly fields: readonly { readonly field: string; readonly value: string }[];
}

export interface ReeveApp {
  readonly look: () => string;
  readonly point: (at: {
    readonly ref: string | null;
    readonly transaction: string | null;
  }) => ReeveDone;
  readonly fill: (fill: ReeveFill) => Promise<ReeveDone>;
  readonly navigate: (href: string, options?: { readonly replace?: boolean }) => void;
  readonly select: (ids: readonly string[]) => void;
  readonly setTheme: (theme: ThemeConfig, scheme: ThemeScheme) => void;
  readonly close: () => Promise<void>;
}

export declare const mountReeve: (element: HTMLElement, host: ReeveHost) => ReeveApp;
