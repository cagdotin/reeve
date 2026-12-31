import { isPageEnabled } from "@reeve/contract/features";
import { AsyncResult } from "effect/reactivity";
import type { Html } from "effect/ui/html";
import { Spinner } from "@reeve/ui/spinner";
import { NotFound } from "#components/NotFound";
import { PageAlert } from "#shell/components/PageAlert";
import { pathOf } from "#shell/place";
import { lazyPart } from "./load-part.ts";
import { AppRoute } from "./routes.ts";
import type { AppRouteValue } from "./routes.ts";

const BudgetPage = lazyPart("BudgetPage", () => import("#budget/components/BudgetPage"));

const HomePage = lazyPart("HomePage", () => import("#dashboards/components/HomePage"));

const PayeesPage = lazyPart("PayeesPage", () => import("#payees/components/PayeesPage"));

const RegisterPage = lazyPart("RegisterPage", () => import("#register/components/RegisterPage"));

const RulesPage = lazyPart("RulesPage", () => import("#rules/components/RulesPage"));

const SchedulesPage = lazyPart(
  "SchedulesPage",
  () => import("#schedules/components/SchedulesPage"),
);

const ReportsPage = lazyPart("ReportsPage", () => import("#reports/components/ReportsPage"));

const ItemSpendingPage = lazyPart(
  "ItemSpendingPage",
  () => import("#items/components/ItemSpendingPage"),
);

const ProductsPage = lazyPart("ProductsPage", () => import("#products/components/ProductsPage"));

const ProductPage = lazyPart("ProductPage", () => import("#products/components/ProductPage"));

const ReceiptsPage = lazyPart("ReceiptsPage", () => import("#receipts/components/ReceiptsPage"));

const ReceiptPage = lazyPart("ReceiptPage", () => import("#receipts/components/ReceiptPage"));

const SettingsPage = lazyPart("SettingsPage", () => import("#settings/components/SettingsPage"));

const DocsPage = lazyPart("DocsPage", () => import("#docs/components/DocsPage"));

const NetWorthPage = lazyPart("NetWorthPage", () => import("#reports/components/NetWorthPage"));

const AgeOfMoneyPage = lazyPart(
  "AgeOfMoneyPage",
  () => import("#reports/components/AgeOfMoneyPage"),
);

const BalanceForecastPage = lazyPart(
  "BalanceForecastPage",
  () => import("#reports/components/BalanceForecastPage"),
);

const BudgetAnalysisPage = lazyPart(
  "BudgetAnalysisPage",
  () => import("#reports/components/BudgetAnalysisPage"),
);

const CalendarPage = lazyPart("CalendarPage", () => import("#reports/components/CalendarPage"));

const CashFlowPage = lazyPart("CashFlowPage", () => import("#reports/components/CashFlowPage"));

const CrossoverPage = lazyPart("CrossoverPage", () => import("#reports/components/CrossoverPage"));

const CustomReportPage = lazyPart(
  "CustomReportPage",
  () => import("#reports/components/CustomReportPage"),
);

const FormulaPage = lazyPart("FormulaPage", () => import("#reports/components/FormulaPage"));

const MonteCarloPage = lazyPart(
  "MonteCarloPage",
  () => import("#reports/components/MonteCarloPage"),
);

const SankeyPage = lazyPart("SankeyPage", () => import("#reports/components/SankeyPage"));

const SpendingPage = lazyPart("SpendingPage", () => import("#reports/components/SpendingPage"));

const SummaryPage = lazyPart("SummaryPage", () => import("#reports/components/SummaryPage"));

const TagsPage = lazyPart("TagsPage", () => import("#reports/components/TagsPage"));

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
