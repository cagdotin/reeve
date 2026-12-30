import type {
  AccountScope,
  ReportType,
  SavedReport,
  SavedReportInfo,
  Widget,
  WidgetConfig,
  WidgetType as WidgetTypeSchema,
} from "@reeve/contract/catalog";
import { effectiveScope, followsScope, sameScope } from "@reeve/contract/rules";
import { savedReportHref } from "#reports/library";
import { AppRoute } from "#routes";
import type { Size } from "./grid-layout.ts";

export type WidgetType = typeof WidgetTypeSchema.Type;

type WidgetKind = "report" | "summary" | "work-list" | "text";

export const UPCOMING_DAYS = 31;

export interface WidgetField {
  readonly key: "daysAhead";
  readonly label: string;
  readonly fallback: number;
  readonly min: number;
  readonly max: number;
}

export interface WidgetTarget {
  readonly href: string;
  readonly label: string;
}

interface NewWidget {
  readonly label: string;
  readonly height?: number;
  readonly settings?: Readonly<Record<string, string>>;
}

export interface WidgetSpec {
  readonly label: string;
  readonly kind: WidgetKind;
  readonly report?: ReportType;
  readonly min: Size;
  readonly add?: NewWidget;
  readonly fontSize?: number;
  readonly fields?: readonly WidgetField[];
  readonly target?: WidgetTarget;
}

const SMALL: Size = { w: 3, h: 2 };

const report = (type: ReportType, label: string, add: NewWidget, min = SMALL): WidgetSpec => ({
  label,
  kind: "report",
  report: type,
  min,
  add,
});

const OPEN_BUDGET: WidgetTarget = { href: AppRoute.Budget.href(), label: "Open budget" };

const ALL_TRANSACTIONS: WidgetTarget = {
  href: AppRoute.Register.href({ params: { account: "all" } }),
  label: "All transactions",
};

export const WIDGETS: Readonly<Record<WidgetType, WidgetSpec>> = {
  "cash-flow-card": report("cash-flow", "Cash Flow", { label: "Cash flow graph" }, { w: 2, h: 2 }),
  "net-worth-card": report("net-worth", "Net Worth", { label: "Net worth graph" }),
  "crossover-card": report("crossover", "Crossover Point", { label: "Crossover point" }),
  "age-of-money-card": report("age-of-money", "Age of Money", { label: "Age of Money" }),
  "spending-card": report("spending", "Monthly Spending", { label: "Spending analysis" }),
  "budget-analysis-card": report("budget-analysis", "Budget Analysis", {
    label: "Budget analysis",
  }),
  "balance-forecast-card": report("balance-forecast", "Balance Forecast", {
    label: "Balance forecast",
  }),
  "monte-carlo-card": report("monte-carlo", "Monte Carlo Analysis", {
    label: "Monte Carlo analysis",
  }),
  "markdown-card": {
    label: "Text",
    kind: "text",
    min: { w: 2, h: 1 },
    add: {
      label: "Text widget",
      settings: {
        content: "### Text Widget\n\nEdit this widget to change the **markdown** content.",
      },
    },
  },
  "summary-card": {
    ...report("summary", "Summary", { label: "Summary card" }, { w: 2, h: 2 }),
    fontSize: 20,
  },
  "calendar-card": report("calendar", "Calendar", { label: "Calendar card" }),
  "formula-card": {
    ...report(
      "formula",
      "Formula",
      { label: "Formula card", settings: { formula: "=1+1" } },
      { w: 1, h: 1 },
    ),
    fontSize: 28,
  },
  "sankey-card": report("sankey", "Sankey", { label: "Sankey card", height: 3 }, { w: 3, h: 3 }),
  "custom-report": {
    label: "Custom report",
    kind: "report",
    report: "custom",
    min: { w: 2, h: 1 },
  },
  "home-insight": {
    label: "This month",
    kind: "summary",
    min: { w: 3, h: 3 },
    add: { label: "This month", height: 3 },
    target: OPEN_BUDGET,
  },
  "category-pace": {
    label: "Categories",
    kind: "summary",
    min: SMALL,
    add: { label: "Category pace", height: 3 },
    target: OPEN_BUDGET,
  },
  "account-balances": {
    label: "Accounts",
    kind: "summary",
    min: SMALL,
    add: { label: "Account balances", height: 3 },
    target: ALL_TRANSACTIONS,
  },
  "upcoming-transactions": {
    label: "Coming up",
    kind: "work-list",
    min: SMALL,
    add: { label: "Coming up", height: 3 },
    fields: [{ key: "daysAhead", label: "Days ahead", fallback: UPCOMING_DAYS, min: 1, max: 366 }],
    target: { href: AppRoute.Schedules.href(), label: "All schedules" },
  },
  "recent-transactions": {
    label: "Latest transactions",
    kind: "work-list",
    min: SMALL,
    add: { label: "Latest transactions", height: 3 },
    target: ALL_TRANSACTIONS,
  },
};

export const isWidgetType = (type: string): type is WidgetType => Object.hasOwn(WIDGETS, type);

export const specOf = (type: string): WidgetSpec | undefined =>
  isWidgetType(type) ? WIDGETS[type] : undefined;

export const minOf = (type: string | undefined): Size =>
  (type === undefined ? undefined : specOf(type))?.min ?? SMALL;

const USUAL_HEIGHT = 2;

const PLACEMENT = { version: 1, title: null, presentation: {} } as const;

const INHERIT = { accounts: { mode: "inherit" } } as const;

const placementOf = ({ add, kind, report: type }: WidgetSpec): WidgetConfig => {
  const settings = add?.settings ?? {};

  if (kind === "text") {
    return { ...PLACEMENT, settings };
  }

  return type === undefined
    ? { ...PLACEMENT, scope: INHERIT, settings }
    : { ...PLACEMENT, scope: INHERIT };
};

export const additionOf = (type: WidgetType) => {
  const spec = WIDGETS[type];
  const placed = { type, config: placementOf(spec), height: spec.add?.height ?? USUAL_HEIGHT };

  return spec.report === undefined
    ? placed
    : { ...placed, report: { settings: spec.add?.settings ?? {} } };
};

const named = (text: string | null | undefined) =>
  text === null || text === undefined || text === "" ? undefined : text;

export const widgetName = (widget: Pick<Widget, "type" | "config">, reportName?: string): string =>
  named(widget.config?.title) ??
  named(reportName) ??
  specOf(widget.type)?.label ??
  widget.type.replace(/-card$/u, "").replaceAll("-", " ");

export const widgetLabel = (widget: Widget, reportName?: string): string =>
  specOf(widget.type)?.kind === "text" ? "text widget" : widgetName(widget, reportName);

export const widgetTarget = (
  widget: Widget,
  name: string,
  opened?: AccountScope,
): WidgetTarget | null => {
  const spec = specOf(widget.type);

  if (spec === undefined || widget.availability !== "available") {
    return null;
  }

  return spec.report === undefined || widget.reportId === null
    ? (spec.target ?? null)
    : { href: savedReportHref(spec.report, widget.reportId, opened), label: `Open ${name}` };
};

export const isSavedReport = (info: SavedReportInfo | undefined): info is SavedReport =>
  info !== undefined && "definition" in info;

export interface WidgetScopes {
  readonly shown?: AccountScope | undefined;
  readonly opened?: AccountScope | undefined;
  readonly fixed?: AccountScope | undefined;
}

export const widgetScopes = (
  config: WidgetConfig | null,
  saved: SavedReportInfo | undefined,
): WidgetScopes => {
  if (!isSavedReport(saved) || !followsScope(saved.definition)) {
    return {};
  }

  const placement = config !== null && "scope" in config ? config.scope?.accounts : undefined;
  const own = saved.definition.scope.accounts;
  const shown = effectiveScope({ placement, saved: own });

  return {
    shown,
    opened: sameScope(shown, own) ? undefined : shown,
    fixed: placement?.mode === "fixed" ? shown : undefined,
  };
};
