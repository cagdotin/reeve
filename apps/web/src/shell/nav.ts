import type { IconData } from "@reeve/ui/icon";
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
} from "@reeve/ui/icons";
import { inApp } from "#routes";

export const REGISTER_ALL = inApp("/accounts/all");

const HOME = inApp("/");

const isWithin = (path: string, to: string) => path === to || path.startsWith(`${to}/`);

export interface Tab {
  readonly to: string;
  readonly root: string;
  readonly label: string;
  readonly icon: IconData;
  readonly keywords: string;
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

export const DESTINATIONS: readonly Destination[] = [
  {
    id: "home",
    label: "Home",
    to: HOME,
    icon: House,
    hotkey: "h",
    tabs: [
      { ...page(HOME, "Dashboards", LayoutGrid, "home today widgets"), resumes: true },
      {
        ...page(inApp("/reports"), "Reports", ChartColumn, "all reports library charts"),
        hotkey: "r",
      },
    ],
  },
  { id: "budget", label: "Budget", to: inApp("/budget"), icon: PiggyBank, hotkey: "b", tabs: [] },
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
        root: inApp("/accounts"),
        label: "Transactions",
        icon: BookOpen,
        keywords: "register all accounts ledger search balances banks",
      },
      page(inApp("/payees"), "Payees", Users, "merchants merge"),
      page(inApp("/rules"), "Rules", WandSparkles, "automate categorize rename"),
      page(inApp("/schedules"), "Schedules", CalendarClock, "bills recurring upcoming"),
    ],
  },
  {
    id: "purchases",
    label: "Purchases",
    to: inApp("/receipts"),
    icon: ShoppingBasket,
    hotkey: "p",
    tabs: [
      page(inApp("/receipts"), "Receipts", Receipt, "itemized photos"),
      page(inApp("/products"), "Products", Package, "prices stores"),
    ],
  },
  {
    id: "docs",
    label: "Docs",
    to: inApp("/docs"),
    icon: FileText,
    hotkey: "d",
    sidebar: true,
    tabs: [],
  },
  {
    id: "settings",
    label: "Settings",
    to: inApp("/settings/general"),
    icon: Settings,
    hotkey: "s",
    sidebar: true,
    tabs: [
      page(inApp("/settings/general"), "General", SlidersHorizontal, "settings preferences"),
      page(inApp("/settings/books"), "Books", Library, "settings"),
      page(inApp("/settings/banks"), "Banks", Landmark, "settings"),
      page(inApp("/settings/appearance"), "Appearance", Palette, "settings theme"),
      page(inApp("/settings/agents"), "Agents", Bot, "settings mcp"),
    ],
  },
];

export const STEWARD = { label: "Steward", icon: ConciergeBell } as const;

export const isTabAt = (tab: Tab, path: string) =>
  tab.root === HOME ? path === HOME : isWithin(path, tab.root);

const isHere = (destination: Destination, path: string) =>
  destination.tabs.some((tab) => isTabAt(tab, path)) ||
  (destination.to !== HOME && isWithin(path, destination.to));

export const destinationOf = (path: string): Destination | undefined =>
  DESTINATIONS.find((destination) => isHere(destination, path));

type PageLead =
  | {
      readonly kind: "tabs";
      readonly destination: Destination;
      readonly tab: Tab | undefined;
      readonly open: boolean;
    }
  | { readonly kind: "none" };

export const leadOf = (path: string, ofWidget = false): PageLead => {
  const destination = destinationOf(path);
  if (destination === undefined || destination.tabs.length === 0) {
    return { kind: "none" };
  }
  const shown = ofWidget ? HOME : path;
  const tab = destination.tabs.find((candidate) => isTabAt(candidate, shown));
  const open = destination.scoped !== true && tab !== undefined && tab.to !== path;
  return { kind: "tabs", destination, tab, open };
};
