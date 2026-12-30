import {
  BookOpenIcon,
  CalendarClockIcon,
  ChartColumnIcon,
  ConciergeBellIcon,
  FileTextIcon,
  HomeIcon,
  LandmarkIcon,
  LayoutGridIcon,
  PackageIcon,
  PiggyBankIcon,
  ReceiptIcon,
  SettingsIcon,
  ShoppingBasketIcon,
  UsersIcon,
  WandSparklesIcon,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { isPageEnabled } from "@reeve/contract/features";
import { SETTINGS_SECTIONS } from "./settings-sections.ts";

export const REGISTER_ALL = "/accounts/all";

export const within = (path: string, to: string) => path === to || path.startsWith(`${to}/`);

export interface Tab {
  readonly to: string;
  readonly label: string;
  readonly icon: LucideIcon;
  readonly keywords?: string;
  readonly active: (path: string) => boolean;
  readonly nested?: true;
  readonly resumes?: true;
  readonly hotkey?: string;
}

export interface Destination {
  readonly id: string;
  readonly label: string;
  readonly to: string;
  readonly icon: LucideIcon;
  readonly hotkey: string;
  readonly tabs: readonly Tab[];
  readonly scoped?: true;
  readonly sidebar?: true;
}

const page = (to: string, label: string, icon: LucideIcon, keywords?: string): Tab =>
  keywords === undefined
    ? { to, label, icon, active: (path) => within(path, to) }
    : { to, label, icon, keywords, active: (path) => within(path, to) };

const destinations: readonly Destination[] = [
  {
    id: "home",
    label: "Home",
    to: "/",
    icon: HomeIcon,
    hotkey: "h",
    tabs: [
      {
        to: "/",
        label: "Dashboards",
        icon: LayoutGridIcon,
        keywords: "home today widgets",
        active: (path) => path === "/",
        resumes: true,
      },
      {
        to: "/reports",
        label: "Reports",
        icon: ChartColumnIcon,
        keywords: "all reports library charts",
        active: (path) => within(path, "/reports"),
        nested: true,
        resumes: true,
        hotkey: "r",
      },
    ],
  },
  {
    id: "budget",
    label: "Budget",
    to: "/budget",
    icon: PiggyBankIcon,
    hotkey: "b",
    tabs: [],
  },
  {
    id: "accounts",
    label: "Accounts",
    to: REGISTER_ALL,
    icon: LandmarkIcon,
    hotkey: "a",
    scoped: true,
    tabs: [
      {
        to: REGISTER_ALL,
        label: "Transactions",
        icon: BookOpenIcon,
        keywords: "register all accounts ledger search balances banks",
        active: (path) => within(path, "/accounts"),
        nested: true,
      },
      page("/payees", "Payees", UsersIcon, "merchants merge"),
      page("/rules", "Rules", WandSparklesIcon, "automate categorize rename"),
      page("/schedules", "Schedules", CalendarClockIcon, "bills recurring upcoming"),
    ],
  },
  {
    id: "purchases",
    label: "Purchases",
    to: "/receipts",
    icon: ShoppingBasketIcon,
    hotkey: "p",
    tabs: [
      page("/receipts", "Receipts", ReceiptIcon, "itemized photos"),
      page("/products", "Products", PackageIcon, "prices stores"),
    ],
  },
  {
    id: "docs",
    label: "Docs",
    to: "/docs",
    icon: FileTextIcon,
    hotkey: "d",
    sidebar: true,
    tabs: [],
  },
  {
    id: "settings",
    label: "Settings",
    to: "/settings/general",
    icon: SettingsIcon,
    hotkey: "s",
    sidebar: true,
    tabs: SETTINGS_SECTIONS.map(({ id, label, icon, keywords }) =>
      page(`/settings/${id}`, label, icon, keywords),
    ),
  },
];

export const DESTINATIONS = destinations.filter((destination) => isPageEnabled(destination.to));

export const STEWARD = { label: "Steward", icon: ConciergeBellIcon } as const;

const isHere = (destination: Destination, path: string) =>
  destination.tabs.some((tab) => tab.active(path)) || within(path, destination.to);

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

  const tab = destination.tabs.find((candidate) => candidate.active(path));

  if (tab?.to === path || tab?.nested === true) {
    return { kind: "tabs", destination };
  }

  return { kind: "back", to: tab?.to ?? destination.to };
};
