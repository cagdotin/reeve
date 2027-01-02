import { AccountScope, RECEIPT_CHECKS } from "@reeve/contract/catalog";
import { RECEIPT_STAGES } from "@reeve/contract/receipts";
import { Schema } from "effect";
import { Route } from "effect/ui";
import {
  DayParam,
  IdsParam,
  JsonParam,
  MonthParam,
  RangeParam,
  TextParam,
} from "./search-params.ts";

export const SETTINGS_IDS = ["general", "books", "banks", "appearance", "agents"] as const;

export type SettingsId = (typeof SETTINGS_IDS)[number];

export const PRODUCT_TABS = ["unassigned", "named", "changes"] as const;

export const RECEIPT_STAGE_FILTERS = [...RECEIPT_STAGES, "unfinished"] as const;

const Opening = Schema.optional(Schema.Literal("yes"));

const explored = {
  explore: JsonParam(Schema.Record(Schema.String, Schema.Unknown)),
  scope: JsonParam(AccountScope),
};

const report = { report: TextParam, widget: TextParam, ...explored };

const scoped = { account: TextParam };

const landings = Route.union({
  Register: Route.make("/accounts/:account", {
    params: { account: Schema.String },
    search: {
      accounts: IdsParam,
      categories: IdsParam,
      payees: IdsParam,
      status: IdsParam,
      month: MonthParam,
      check: Schema.optional(Schema.Literals(["uncategorized", "stale"])),
    },
  }),
  Reports: Route.make("/reports", { search: { page: TextParam } }),
  Settings: Route.make("/settings/:section", {
    params: { section: Schema.Literals(SETTINGS_IDS) },
  }),
});

export const AppRoute = Route.union(
  {
    Home: Route.make("/", { search: { dashboard: TextParam } }),
    Budget: Route.make("/budget", { search: { month: MonthParam } }),
    Register: landings.routes.Register,
    Payees: Route.make("/payees", { search: scoped }),
    Rules: Route.make("/rules", { search: { payee: IdsParam, ...scoped } }),
    Schedules: Route.make("/schedules", { search: scoped }),
    Reports: landings.routes.Reports,
    ReportAgeOfMoney: Route.make("/reports/age-of-money", { search: report }),
    ReportBalanceForecast: Route.make("/reports/balance-forecast", { search: report }),
    ReportBudgetAnalysis: Route.make("/reports/budget-analysis", { search: report }),
    ReportCalendar: Route.make("/reports/calendar", { search: report }),
    ReportCashFlow: Route.make("/reports/cash-flow", { search: report }),
    ReportCrossover: Route.make("/reports/crossover", { search: report }),
    ReportCustom: Route.make("/reports/custom", {
      search: { id: TextParam, widget: TextParam, ...explored },
    }),
    ReportFormula: Route.make("/reports/formula", { search: report }),
    ReportMonteCarlo: Route.make("/reports/monte-carlo", { search: report }),
    ReportNetWorth: Route.make("/reports/net-worth", { search: report }),
    ReportSankey: Route.make("/reports/sankey", { search: report }),
    ReportSpending: Route.make("/reports/spending", { search: report }),
    ReportSummary: Route.make("/reports/summary", { search: report }),
    ReportTags: Route.make("/reports/tags"),
    ReportItems: Route.make("/reports/items"),
    Receipts: Route.make("/receipts", {
      search: {
        range: RangeParam,
        from: DayParam,
        to: DayParam,
        month: MonthParam,
        store: IdsParam,
        status: IdsParam,
        category: TextParam,
        stage: Schema.optional(Schema.Literals(RECEIPT_STAGE_FILTERS)),
        check: Schema.optional(Schema.Literals(RECEIPT_CHECKS)),
        new: Opening,
      },
    }),
    Receipt: Route.make("/receipts/:receipt", { params: { receipt: Schema.String } }),
    Products: Route.make("/products", {
      search: {
        tab: Schema.optional(Schema.Literals(PRODUCT_TABS)),
        range: RangeParam,
        category: IdsParam,
        price: IdsParam,
        status: IdsParam,
        new: Opening,
      },
    }),
    Product: Route.make("/products/:product", { params: { product: Schema.String } }),
    Docs: Route.make("/docs/*"),
    Settings: landings.routes.Settings,
    NotFound: Route.make("/*"),
  },
  Route.redirect("/accounts", () => landings.Register({ params: { account: "all" } })),
  Route.redirect("/reports/library", () => landings.Reports()),
  Route.redirect("/settings", () => landings.Settings({ params: { section: "general" } })),
  Route.redirect("/settings/:other", () => landings.Settings({ params: { section: "general" } })),
);

AppRoute.setBase(import.meta.env.BASE_URL);

const PREFIX = AppRoute.base().replace(/\/$/u, "");

export const inApp = (path: string) => `${PREFIX}${path}`;

export type AppRouteValue = typeof AppRoute.Type;

const isReports = AppRoute.isAnyOf(["Reports"]);

export const movedTo = (route: AppRouteValue): AppRouteValue | null =>
  isReports(route) && route.search.page !== undefined
    ? AppRoute.Home({ search: { dashboard: route.search.page } })
    : null;
