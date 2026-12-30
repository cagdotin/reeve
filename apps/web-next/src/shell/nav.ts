import { isPageEnabled } from "@reeve/contract/features";
import type { IconData } from "@reeve/ui-next/icon";
import {
  BookOpen,
  Bot,
  CalendarClock,
  ChartColumn,
  ConciergeBell,
  FileText,
  House,
  Landmark,
  LayoutGrid,
  Library,
  Package,
  Palette,
  PiggyBank,
  Receipt,
  Settings,
  ShoppingBasket,
  SlidersHorizontal,
  Users,
  WandSparkles,
} from "@reeve/ui-next/icons";

export const REGISTER_ALL = "/accounts/all";

const isWithin = (path: string, to: string) => path === to || path.startsWith(`${to}/`);

export interface Tab {
  readonly to: string;
  readonly root: string;
  readonly label: string;
  readonly icon: IconData;
  readonly keywords: string;
  readonly nested?: true;
  readonly resumes?: true;
  readonly hotkey?: string;
}

export interface Destination {
  readonly id: string;
  readonly label: string;
  readonly to: string;
  readonly icon: IconData;
  readonly hotkey: string;
  readonly tabs: readonly Tab[];
  readonly scoped?: true;
  readonly sidebar?: true;
}

const page = (to: string, label: string, icon: IconData, keywords: string): Tab => ({
  to,
  root: to,
  label,
  icon,
  keywords,
});

const destinations: readonly Destination[] = [
  {
    id: "home",
    label: "Home",
    to: "/",
    icon: House,
    hotkey: "h",
    tabs: [
      { ...page("/", "Dashboards", LayoutGrid, "home today widgets"), resumes: true },
      {
        ...page("/reports", "Reports", ChartColumn, "all reports library charts"),
        nested: true,
        resumes: true,
        hotkey: "r",
      },
    ],
  },
  { id: "budget", label: "Budget", to: "/budget", icon: PiggyBank, hotkey: "b", tabs: [] },
  {
    id: "accounts",
    label: "Accounts",
    to: REGISTER_ALL,
    icon: Landmark,
    hotkey: "a",
    scoped: true,
    tabs: [
      {
        to: REGISTER_ALL,
        root: "/accounts",
        label: "Transactions",
        icon: BookOpen,
        keywords: "register all accounts ledger search balances banks",
        nested: true,
      },
      page("/payees", "Payees", Users, "merchants merge"),
      page("/rules", "Rules", WandSparkles, "automate categorize rename"),
      page("/schedules", "Schedules", CalendarClock, "bills recurring upcoming"),
    ],
  },
  {
    id: "purchases",
    label: "Purchases",
    to: "/receipts",
    icon: ShoppingBasket,
    hotkey: "p",
    tabs: [
      page("/receipts", "Receipts", Receipt, "itemized photos"),
      page("/products", "Products", Package, "prices stores"),
    ],
  },
  {
    id: "docs",
    label: "Docs",
    to: "/docs",
    icon: FileText,
    hotkey: "d",
    sidebar: true,
    tabs: [],
  },
  {
    id: "settings",
    label: "Settings",
    to: "/settings/general",
    icon: Settings,
    hotkey: "s",
    sidebar: true,
    tabs: [
      page("/settings/general", "General", SlidersHorizontal, "settings preferences"),
      page("/settings/books", "Books", Library, "settings"),
      page("/settings/banks", "Banks", Landmark, "settings"),
      page("/settings/appearance", "Appearance", Palette, "settings theme"),
      page("/settings/agents", "Agents", Bot, "settings mcp"),
    ],
  },
];

export const DESTINATIONS = destinations.filter(({ to }) => isPageEnabled(to));

export const STEWARD = { label: "Steward", icon: ConciergeBell } as const;

export const isTabAt = (tab: Tab, path: string) =>
  tab.root === "/" ? path === "/" : isWithin(path, tab.root);

const isHere = (destination: Destination, path: string) =>
  destination.tabs.some((tab) => isTabAt(tab, path)) ||
  (destination.to !== "/" && isWithin(path, destination.to));

export const destinationOf = (path: string): Destination | undefined =>
  isPageEnabled(path) ? DESTINATIONS.find((destination) => isHere(destination, path)) : undefined;

export type PageLead =
  | { readonly kind: "tabs"; readonly destination: Destination }
  | { readonly kind: "back"; readonly to: string }
  | { readonly kind: "none" };

export const leadOf = (path: string): PageLead => {
  const destination = destinationOf(path);

  if (destination === undefined || destination.tabs.length === 0) {
    return { kind: "none" };
  }

  const tab = destination.tabs.find((candidate) => isTabAt(candidate, path));

  return tab?.to === path || tab?.nested === true
    ? { kind: "tabs", destination }
    : { kind: "back", to: tab?.to ?? destination.to };
};
