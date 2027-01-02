import type { Account, Book, BookInfo } from "@reeve/contract";
import {
  BookCopy,
  BookOpen,
  ChartColumn,
  Circle,
  FileText,
  FolderTree,
  Landmark,
  LayoutGrid,
  Moon,
  Package,
  ReceiptText,
  Redo2,
  Settings,
  Undo2,
} from "@reeve/ui/icons";
import type { IconData } from "@reeve/ui/icon";
import { REPORT_LIBRARY, savedReportHref } from "#reports/library";
import { AppRoute, inApp } from "#routes";
import { DESTINATIONS } from "#shell/nav";
import type { Destination } from "#shell/nav";
import { tabHref } from "#shell/trail";
import type { Trail } from "#shell/trail";
import type { LauncherAction, LauncherPageName, LauncherPages } from "./launcher.ts";

export interface LauncherSources {
  readonly book: Book;
  readonly trail: Trail;
  readonly choosesTheme: boolean;
  readonly accounts: readonly Pick<Account, "id" | "name">[];
  readonly books: readonly Pick<BookInfo, "id" | "name">[];
  readonly dashboards: readonly { readonly id: string; readonly name: string }[];
  readonly savedReports: readonly {
    readonly id: string;
    readonly name: string;
    readonly type: string;
  }[];
  readonly docs: readonly { readonly path: string; readonly title: string }[];
}

const GO_TO = "Go to";

const BROWSE = "Browse";

const DO = "Actions";

const TOGGLE_THEME: LauncherAction = {
  id: "do:theme",
  label: "Toggle dark mode",
  icon: Moon,
  group: DO,
  keywords: "theme",
  deed: { kind: "theme" },
};

const toDestination = (trail: Trail, destination: Destination): readonly LauncherAction[] =>
  destination.tabs.length === 0
    ? [
        {
          id: `go:${destination.to}`,
          label: destination.label,
          icon: destination.icon,
          group: GO_TO,
          shortcut: [destination.hotkey],
          deed: { kind: "go", to: destination.to },
        },
      ]
    : destination.tabs.map((tab) => {
        const hotkey = tab.hotkey ?? (tab.to === destination.to ? destination.hotkey : undefined);
        return {
          id: `go:${tab.to}`,
          label: tab.label,
          icon: tab.icon,
          group: GO_TO,
          keywords: `${destination.label} ${tab.keywords}`,
          shortcut: hotkey === undefined ? [] : [hotkey],
          deed: { kind: "go", to: tabHref(trail, tab) },
        };
      });

const PURCHASES: readonly LauncherAction[] = [
  {
    id: "go:unassigned",
    label: "Unassigned receipt lines",
    icon: Package,
    group: GO_TO,
    deed: { kind: "go", to: AppRoute.Products.href({ search: { tab: "unassigned" } }) },
  },
  {
    id: "go:price-changes",
    label: "Price changes",
    icon: Package,
    group: GO_TO,
    deed: { kind: "go", to: AppRoute.Products.href({ search: { tab: "changes" } }) },
  },
];

const NEW_PURCHASES: readonly LauncherAction[] = [
  {
    id: "do:new-receipt",
    label: "New receipt",
    icon: ReceiptText,
    group: DO,
    keywords: "add photo purchase",
    deed: { kind: "go", to: AppRoute.Receipts.href({ search: { new: "yes" } }) },
  },
  {
    id: "do:new-product",
    label: "New product",
    icon: Package,
    group: DO,
    keywords: "add item",
    deed: { kind: "go", to: AppRoute.Products.href({ search: { new: "yes" } }) },
  },
];

const steps = [
  { page: "accounts", label: "Accounts", icon: Landmark },
  { page: "dashboards", label: "Dashboards", icon: LayoutGrid },
  { page: "reports", label: "Reports", icon: ChartColumn },
  { page: "docs", label: "Documents", icon: FileText },
  { page: "books", label: "Books", icon: BookCopy },
  { page: "settings", label: "Settings", icon: Settings },
] as const satisfies readonly {
  readonly page: LauncherPageName;
  readonly label: string;
  readonly icon: IconData;
}[];

export const topActions = ({
  accounts,
  choosesTheme,
  trail,
}: LauncherSources): readonly LauncherAction[] => [
  ...DESTINATIONS.filter(({ id }) => id !== "settings").flatMap((destination) =>
    toDestination(trail, destination),
  ),
  {
    id: "go:categories",
    label: "Categories",
    icon: FolderTree,
    group: GO_TO,
    keywords: "budget groups hide nest",
    deed: { kind: "go", to: inApp("/budget") },
  },
  {
    id: "go:uncategorized",
    label: "Uncategorized transactions",
    icon: BookOpen,
    group: GO_TO,
    deed: { kind: "go", to: inApp("/accounts/uncategorized") },
  },
  ...PURCHASES,
  ...steps.flatMap(({ icon, label, page }): readonly LauncherAction[] =>
    page === "accounts" && accounts.length === 0
      ? []
      : [{ id: `page:${page}`, label, icon, group: BROWSE, deed: { kind: "step", page } }],
  ),
  ...NEW_PURCHASES,
  {
    id: "do:undo",
    label: "Undo",
    icon: Undo2,
    group: DO,
    shortcut: ["⌘", "Z"],
    deed: { kind: "undo" },
  },
  {
    id: "do:redo",
    label: "Redo",
    icon: Redo2,
    group: DO,
    shortcut: ["⇧", "⌘", "Z"],
    deed: { kind: "redo" },
  },
  ...(choosesTheme ? [TOGGLE_THEME] : []),
];

const SETTINGS_TABS = DESTINATIONS.find(({ id }) => id === "settings")?.tabs ?? [];

export const launcherPages = (sources: LauncherSources): LauncherPages => ({
  accounts: {
    title: "Accounts",
    placeholder: "Search accounts…",
    actions: sources.accounts.map(({ id, name }) => ({
      id: `account:${id}`,
      label: name,
      icon: Landmark,
      group: "Accounts",
      keywords: "account",
      deed: { kind: "go", to: AppRoute.Register.href({ params: { account: id } }) },
    })),
  },
  dashboards: {
    title: "Dashboards",
    placeholder: "Search dashboards…",
    actions: sources.dashboards.map(({ id, name }) => ({
      id: `dashboard:${id}`,
      label: name,
      icon: LayoutGrid,
      group: "Dashboards",
      keywords: "dashboard",
      deed: { kind: "go", to: AppRoute.Home.href({ search: { dashboard: id } }) },
    })),
  },
  reports: {
    title: "Reports",
    placeholder: "Search reports…",
    actions: [
      ...sources.savedReports.map(({ id, name, type }): LauncherAction => ({
        id: `saved-report:${id}`,
        label: name,
        icon: ChartColumn,
        group: "Reports",
        keywords: "saved report",
        deed: { kind: "go", to: savedReportHref(type, id) },
      })),
      ...REPORT_LIBRARY.flatMap(({ reports }) =>
        reports.map(({ about, icon, label, to }): LauncherAction => ({
          id: `report:${to}`,
          label,
          icon,
          group: "Reports",
          keywords: `report ${about}`,
          deed: { kind: "go", to },
        })),
      ),
    ],
  },
  docs: {
    title: "Documents",
    placeholder: "Search documents…",
    actions: sources.docs.map(({ path, title }) => ({
      id: `doc:${path}`,
      label: title,
      icon: FileText,
      group: "Documents",
      keywords: "doc",
      deed: { kind: "go", to: path },
    })),
  },
  books: {
    title: "Books",
    placeholder: "Search books…",
    actions: sources.books.map(({ id, name }) => ({
      id: `book:${id}`,
      label: name,
      icon: Circle,
      filled: id === sources.book.id,
      group: "Books",
      keywords: "book",
      deed: { kind: "book", book: id },
    })),
  },
  settings: {
    title: "Settings",
    placeholder: "Search settings…",
    actions: SETTINGS_TABS.map(({ icon, keywords, label, to }) => ({
      id: `go:${to}`,
      label,
      icon,
      group: "Settings",
      keywords,
      deed: { kind: "go", to },
    })),
  },
});
