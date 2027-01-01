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

export type Scheme = "light" | "dark";

export type ThemeConfig = Readonly<Record<string, string>>;

export interface ReeveHost {
  readonly path: string;
  readonly fetch: typeof globalThis.fetch;
  readonly theme: ThemeConfig;
  readonly scheme: Scheme;
  readonly onNavigate: (at: { readonly href: string; readonly replace: boolean }) => void;
  readonly onGo: (delta: number) => void;
  readonly onView: (view: ReeveView) => void;
  readonly onAsk: (ask: { readonly text: string | null }) => void;
}

export interface ReevePage {
  readonly navigate: (href: string, options?: { readonly replace?: boolean }) => void;
  readonly select: (ids: readonly string[]) => void;
  readonly setTheme: (theme: ThemeConfig, scheme: Scheme) => void;
  readonly close: () => Promise<void>;
}

export type MountReeve = (element: HTMLElement, host: ReeveHost) => ReevePage;
