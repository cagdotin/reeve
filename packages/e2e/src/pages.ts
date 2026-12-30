import { FEATURES, isPageEnabled } from "@reeve/contract/features";

export interface AppPage {
  readonly label: string;
  readonly to: string;
}

export interface AppDestination extends AppPage {
  readonly id: "home" | "budget" | "accounts" | "purchases" | "docs" | "settings";
  readonly tabs: readonly AppPage[];
}

const destinations: readonly AppDestination[] = [
  {
    id: "home",
    label: "Home",
    to: "/",
    tabs: [
      { label: "Dashboards", to: "/" },
      { label: "Reports", to: "/reports" },
    ],
  },
  { id: "budget", label: "Budget", to: "/budget", tabs: [] },
  {
    id: "accounts",
    label: "Accounts",
    to: "/accounts/all",
    tabs: [
      { label: "Transactions", to: "/accounts/all" },
      { label: "Payees", to: "/payees" },
      { label: "Rules", to: "/rules" },
      { label: "Schedules", to: "/schedules" },
    ],
  },
  {
    id: "purchases",
    label: "Purchases",
    to: "/receipts",
    tabs: [
      { label: "Receipts", to: "/receipts" },
      { label: "Products", to: "/products" },
    ],
  },
  { id: "docs", label: "Docs", to: "/docs", tabs: [] },
  {
    id: "settings",
    label: "Settings",
    to: "/settings/general",
    tabs: [
      { label: "General", to: "/settings/general" },
      { label: "Books", to: "/settings/books" },
      { label: "Banks", to: "/settings/banks" },
      { label: "Appearance", to: "/settings/appearance" },
      { label: "Agents", to: "/settings/agents" },
    ],
  },
];

const reports: readonly AppPage[] = [
  { label: "Net worth", to: "/reports/net-worth" },
  { label: "Age of money", to: "/reports/age-of-money" },
  { label: "Balance forecast", to: "/reports/balance-forecast" },
  { label: "Crossover", to: "/reports/crossover" },
  { label: "Monte Carlo", to: "/reports/monte-carlo" },
  { label: "Spending", to: "/reports/spending" },
  { label: "Cash flow", to: "/reports/cash-flow" },
  { label: "Budget analysis", to: "/reports/budget-analysis" },
  { label: "Sankey", to: "/reports/sankey" },
  { label: "Calendar", to: "/reports/calendar" },
  { label: "Item spending", to: "/reports/items" },
  { label: "Custom report", to: "/reports/custom" },
  { label: "Summary", to: "/reports/summary" },
  { label: "Formula", to: "/reports/formula" },
  { label: "Tags", to: "/reports/tags" },
];

export const DESTINATIONS = destinations.filter((destination) => isPageEnabled(destination.to));

export const REPORTS = reports.filter((report) => isPageEnabled(report.to));

export const pagesOf = (destination: AppDestination): readonly AppPage[] =>
  destination.tabs.length > 0 ? destination.tabs : [destination];

export const SEARCH_SHORTCUTS_INTO_A_PAGE = [
  "Categories",
  "Uncategorized transactions",
  ...(FEATURES.purchases ? ["Unassigned receipt lines", "Price changes"] : []),
];
