import { isPageEnabled } from "@reeve/contract/features";
import { AsyncResult } from "effect/reactivity";
import { Component } from "effect/ui";
import type { Html } from "effect/ui/html";
import { Spinner } from "@reeve/ui-next/spinner";
import { NotFound } from "#components/NotFound";
import { PageAlert } from "#shell/components/PageAlert";
import { pathOf } from "#shell/place";
import { loadPart } from "./load-part.ts";
import { AppRoute } from "./routes.ts";
import type { AppRouteValue } from "./routes.ts";

const BudgetPage = Component.lazy(
  "BudgetPage",
  loadPart(
    () => import("#budget/components/BudgetPage"),
    (module) => module.BudgetPage,
  ),
);

const HomePage = Component.lazy(
  "HomePage",
  loadPart(
    () => import("#dashboards/components/HomePage"),
    (module) => module.HomePage,
  ),
);

const PayeesPage = Component.lazy(
  "PayeesPage",
  loadPart(
    () => import("#payees/components/PayeesPage"),
    (module) => module.PayeesPage,
  ),
);

const RegisterPage = Component.lazy(
  "RegisterPage",
  loadPart(
    () => import("#register/components/RegisterPage"),
    (module) => module.RegisterPage,
  ),
);

const RulesPage = Component.lazy(
  "RulesPage",
  loadPart(
    () => import("#rules/components/RulesPage"),
    (module) => module.RulesPage,
  ),
);

const SchedulesPage = Component.lazy(
  "SchedulesPage",
  loadPart(
    () => import("#schedules/components/SchedulesPage"),
    (module) => module.SchedulesPage,
  ),
);

const ReportsPage = Component.lazy(
  "ReportsPage",
  loadPart(
    () => import("#reports/components/ReportsPage"),
    (module) => module.ReportsPage,
  ),
);

const ItemSpendingPage = Component.lazy(
  "ItemSpendingPage",
  loadPart(
    () => import("#items/components/ItemSpendingPage"),
    (module) => module.ItemSpendingPage,
  ),
);

const ProductsPage = Component.lazy(
  "ProductsPage",
  loadPart(
    () => import("#products/components/ProductsPage"),
    (module) => module.ProductsPage,
  ),
);

const ProductPage = Component.lazy(
  "ProductPage",
  loadPart(
    () => import("#products/components/ProductPage"),
    (module) => module.ProductPage,
  ),
);

const ReceiptsPage = Component.lazy(
  "ReceiptsPage",
  loadPart(
    () => import("#receipts/components/ReceiptsPage"),
    (module) => module.ReceiptsPage,
  ),
);

const ReceiptPage = Component.lazy(
  "ReceiptPage",
  loadPart(
    () => import("#receipts/components/ReceiptPage"),
    (module) => module.ReceiptPage,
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

const NetWorthPage = Component.lazy(
  "NetWorthPage",
  loadPart(
    () => import("#reports/components/NetWorthPage"),
    (module) => module.NetWorthPage,
  ),
);

const AgeOfMoneyPage = Component.lazy(
  "AgeOfMoneyPage",
  loadPart(
    () => import("#reports/components/AgeOfMoneyPage"),
    (module) => module.AgeOfMoneyPage,
  ),
);

const BalanceForecastPage = Component.lazy(
  "BalanceForecastPage",
  loadPart(
    () => import("#reports/components/BalanceForecastPage"),
    (module) => module.BalanceForecastPage,
  ),
);

const BudgetAnalysisPage = Component.lazy(
  "BudgetAnalysisPage",
  loadPart(
    () => import("#reports/components/BudgetAnalysisPage"),
    (module) => module.BudgetAnalysisPage,
  ),
);

const CalendarPage = Component.lazy(
  "CalendarPage",
  loadPart(
    () => import("#reports/components/CalendarPage"),
    (module) => module.CalendarPage,
  ),
);

const CashFlowPage = Component.lazy(
  "CashFlowPage",
  loadPart(
    () => import("#reports/components/CashFlowPage"),
    (module) => module.CashFlowPage,
  ),
);

const CrossoverPage = Component.lazy(
  "CrossoverPage",
  loadPart(
    () => import("#reports/components/CrossoverPage"),
    (module) => module.CrossoverPage,
  ),
);

const CustomReportPage = Component.lazy(
  "CustomReportPage",
  loadPart(
    () => import("#reports/components/CustomReportPage"),
    (module) => module.CustomReportPage,
  ),
);

const FormulaPage = Component.lazy(
  "FormulaPage",
  loadPart(
    () => import("#reports/components/FormulaPage"),
    (module) => module.FormulaPage,
  ),
);

const MonteCarloPage = Component.lazy(
  "MonteCarloPage",
  loadPart(
    () => import("#reports/components/MonteCarloPage"),
    (module) => module.MonteCarloPage,
  ),
);

const SankeyPage = Component.lazy(
  "SankeyPage",
  loadPart(
    () => import("#reports/components/SankeyPage"),
    (module) => module.SankeyPage,
  ),
);

const SpendingPage = Component.lazy(
  "SpendingPage",
  loadPart(
    () => import("#reports/components/SpendingPage"),
    (module) => module.SpendingPage,
  ),
);

const SummaryPage = Component.lazy(
  "SummaryPage",
  loadPart(
    () => import("#reports/components/SummaryPage"),
    (module) => module.SummaryPage,
  ),
);

const TagsPage = Component.lazy(
  "TagsPage",
  loadPart(
    () => import("#reports/components/TagsPage"),
    (module) => module.TagsPage,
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

  if (!isPageEnabled(pathOf(shown))) {
    return NotFound(h, {});
  }

  return AppRoute.match(shown, {
    Home: (route) => HomePage(h, { props: { route }, fallback }),
    Budget: (route) => BudgetPage(h, { props: { route }, fallback }),
    Register: (route) => RegisterPage(h, { props: { route }, fallback }),
    Payees: (route) => PayeesPage(h, { props: { route }, fallback }),
    Rules: (route) => RulesPage(h, { props: { route }, fallback }),
    Schedules: (route) => SchedulesPage(h, { props: { route }, fallback }),
    Reports: (route) => ReportsPage(h, { props: { route }, fallback }),
    ReportAgeOfMoney: (route) => AgeOfMoneyPage(h, { props: { route }, fallback }),
    ReportBalanceForecast: (route) => BalanceForecastPage(h, { props: { route }, fallback }),
    ReportBudgetAnalysis: (route) => BudgetAnalysisPage(h, { props: { route }, fallback }),
    ReportCalendar: (route) => CalendarPage(h, { props: { route }, fallback }),
    ReportCashFlow: (route) => CashFlowPage(h, { props: { route }, fallback }),
    ReportCrossover: (route) => CrossoverPage(h, { props: { route }, fallback }),
    ReportCustom: (route) => CustomReportPage(h, { props: { route }, fallback }),
    ReportFormula: (route) => FormulaPage(h, { props: { route }, fallback }),
    ReportMonteCarlo: (route) => MonteCarloPage(h, { props: { route }, fallback }),
    ReportNetWorth: (route) => NetWorthPage(h, { props: { route }, fallback }),
    ReportSankey: (route) => SankeyPage(h, { props: { route }, fallback }),
    ReportSpending: (route) => SpendingPage(h, { props: { route }, fallback }),
    ReportSummary: (route) => SummaryPage(h, { props: { route }, fallback }),
    ReportTags: (route) => TagsPage(h, { props: { route }, fallback }),
    ReportItems: (route) => ItemSpendingPage(h, { props: { route }, fallback }),
    Receipts: (route) => ReceiptsPage(h, { props: { route }, fallback }),
    Receipt: (route) =>
      ReceiptPage(h, { key: `receipt:${route.params.receipt}`, props: { route }, fallback }),
    Products: (route) => ProductsPage(h, { props: { route }, fallback }),
    Product: (route) =>
      ProductPage(h, { key: `product:${route.params.product}`, props: { route }, fallback }),
    Docs: (route) => DocsPage(h, { props: { route }, fallback }),
    Settings: (route) => SettingsPage(h, { props: { route }, fallback }),
    NotFound: () => NotFound(h, {}),
  });
};
