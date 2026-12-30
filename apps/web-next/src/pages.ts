import { isPageEnabled } from "@reeve/contract/features";
import { AsyncResult } from "effect/reactivity";
import { Component } from "effect/ui";
import type { Html } from "effect/ui/html";
import { Spinner } from "@reeve/ui-next/spinner";
import { NotFound } from "#components/NotFound";
import { NotPorted } from "#components/NotPorted";
import { PageAlert } from "#shell/components/PageAlert";
import { pathOf } from "#shell/place";
import { loadPart } from "./load-part.ts";
import { AppRoute } from "./routes.ts";
import type { AppRouteValue } from "./routes.ts";

const PayeesPage = Component.lazy(
  "PayeesPage",
  loadPart(
    () => import("#payees/components/PayeesPage"),
    (module) => module.PayeesPage,
  ),
);

const SettingsPage = Component.lazy(
  "SettingsPage",
  loadPart(
    () => import("#settings/components/SettingsPage"),
    (module) => module.SettingsPage,
  ),
);

const DocsPage = Component.lazy(
  "DocsPage",
  loadPart(
    () => import("#docs/components/DocsPage"),
    (module) => module.DocsPage,
  ),
);

export const pageAt = <M>(h: Html.H<M>, shown: AppRouteValue) => {
  const fallback = (result: AsyncResult.AsyncResult<never, unknown>) =>
    AsyncResult.isInitial(result)
      ? h.div.class("flex flex-1 items-center justify-center p-10").children(Spinner(h))
      : PageAlert(h, {
          key: "page-failure",
          variant: "error",
          title: "This page could not be loaded",
          description: "Reload to try again.",
        });

  const waiting = (key: string, title: string) => NotPorted(h, { key, props: { title } });

  if (!isPageEnabled(pathOf(shown))) {
    return NotFound(h, {});
  }

  return AppRoute.match(shown, {
    Home: () => waiting("home", "Today"),
    Budget: () => waiting("budget", "Budget"),
    Register: () => waiting("register", "Transactions"),
    Payees: (route) => PayeesPage(h, { props: { route }, fallback }),
    Rules: () => waiting("rules", "Rules"),
    Schedules: () => waiting("schedules", "Schedules"),
    Reports: () => waiting("reports", "All reports"),
    ReportAgeOfMoney: () => waiting("age-of-money", "Age of money"),
    ReportBalanceForecast: () => waiting("balance-forecast", "Balance forecast"),
    ReportBudgetAnalysis: () => waiting("budget-analysis", "Budget analysis"),
    ReportCalendar: () => waiting("calendar", "Calendar"),
    ReportCashFlow: () => waiting("cash-flow", "Cash flow"),
    ReportCrossover: () => waiting("crossover", "Crossover"),
    ReportCustom: () => waiting("custom", "Custom report"),
    ReportFormula: () => waiting("formula", "Formula"),
    ReportMonteCarlo: () => waiting("monte-carlo", "Monte Carlo"),
    ReportNetWorth: () => waiting("net-worth", "Net worth"),
    ReportSankey: () => waiting("sankey", "Sankey"),
    ReportSpending: () => waiting("spending", "Spending"),
    ReportSummary: () => waiting("summary", "Summary"),
    ReportTags: () => waiting("tags", "Tags"),
    ReportItems: () => waiting("items", "Item spending"),
    Receipts: () => waiting("receipts", "Receipts"),
    Receipt: () => waiting("receipt", "Receipt"),
    Products: () => waiting("products", "Products"),
    Product: () => waiting("product", "Product"),
    Docs: (route) => DocsPage(h, { props: { route }, fallback }),
    Settings: (route) => SettingsPage(h, { props: { route }, fallback }),
    NotFound: () => NotFound(h, {}),
  });
};
