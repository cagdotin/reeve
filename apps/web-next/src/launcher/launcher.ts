import type { IconData } from "@reeve/ui-next/icon";

export const LAUNCHER_PAGES = [
  "accounts",
  "dashboards",
  "reports",
  "docs",
  "books",
  "settings",
] as const;

export type LauncherPageName = (typeof LAUNCHER_PAGES)[number];

export type LauncherDeed =
  | { readonly kind: "go"; readonly to: string }
  | { readonly kind: "step"; readonly page: LauncherPageName }
  | { readonly kind: "book"; readonly book: string }
  | { readonly kind: "undo" }
  | { readonly kind: "redo" }
  | { readonly kind: "theme" };

export interface LauncherAction {
  readonly id: string;
  readonly label: string;
  readonly icon: IconData;
  readonly filled?: boolean;
  readonly group: string;
  readonly shortcut?: readonly string[];
  readonly keywords?: string;
  readonly deed: LauncherDeed;
}

export interface LauncherPage {
  readonly title: string;
  readonly placeholder: string;
  readonly actions: readonly LauncherAction[];
}

export type LauncherPages = Readonly<Record<LauncherPageName, LauncherPage>>;

export interface LauncherSection {
  readonly title: string;
  readonly items: readonly LauncherAction[];
}

export const RECENT = "Recent";

const RECENT_LIMIT = 3;

export const readRecent = (saved: string | null): readonly string[] =>
  (saved ?? "").split("\n").filter((id) => id !== "");

export const writeRecent = (recent: readonly string[]) => recent.join("\n");

export const withRecent = (recent: readonly string[], id: string): readonly string[] =>
  [id, ...recent.filter((each) => each !== id)].slice(0, RECENT_LIMIT);

const score = ({ keywords = "", label }: LauncherAction, query: string) => {
  const name = label.toLowerCase();

  if (name.startsWith(query)) {
    return 3;
  }

  if (name.split(/\s+/u).some((word) => word.startsWith(query))) {
    return 2;
  }

  return name.includes(query) || keywords.toLowerCase().includes(query) ? 1 : 0;
};

export const search = (
  actions: readonly LauncherAction[],
  query: string,
): readonly LauncherAction[] =>
  actions
    .flatMap((action) => {
      const points = score(action, query);

      return points === 0 ? [] : [{ action, points }];
    })
    .toSorted((a, b) => b.points - a.points)
    .map(({ action }) => action);

export interface LauncherView {
  readonly actions: readonly LauncherAction[];
  readonly pages: LauncherPages;
  readonly page: LauncherPageName | null;
  readonly query: string;
  readonly recent: readonly string[];
}

const searchable = ({ actions, pages }: Pick<LauncherView, "actions" | "pages">) => [
  ...actions.filter(({ deed }) => deed.kind !== "step"),
  ...LAUNCHER_PAGES.flatMap((name) => pages[name].actions),
];

export const sectionsOf = (view: LauncherView): readonly LauncherSection[] => {
  const opened = view.page === null ? null : view.pages[view.page];
  const query = view.query.trim().toLowerCase();

  if (query !== "") {
    const items = search(opened?.actions ?? searchable(view), query);

    return items.length === 0 ? [] : [{ title: opened?.title ?? "Results", items }];
  }

  if (opened !== null) {
    return [{ title: opened.title, items: opened.actions }];
  }

  const everything = searchable(view);

  const recents = view.recent.flatMap((id) => everything.find((action) => action.id === id) ?? []);

  const groups = [...Map.groupBy(view.actions, ({ group }) => group)].map(
    ([title, items]): LauncherSection => ({ title, items }),
  );

  return recents.length === 0 ? groups : [{ title: RECENT, items: recents }, ...groups];
};
