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

interface WidgetField {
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
  readonly about?: string;
  readonly settings?: Readonly<Record<string, string>>;
}

export interface WidgetSpec {
  readonly label: string;
  readonly kind: WidgetKind;
  readonly report?: ReportType;
  readonly min: Size;
  readonly size: Size;
  readonly add?: NewWidget;
  readonly fontSize?: number;
  readonly fields?: readonly WidgetField[];
  readonly target?: WidgetTarget;
}

const SMALL: Size = { w: 3, h: 2 };

const HALF: Size = { w: 6, h: 3 };

const report = (
  type: ReportType,
  label: string,
  {
    min = SMALL,
    settings,
    size = HALF,
  }: Partial<Pick<WidgetSpec, "min" | "size">> & Pick<NewWidget, "settings"> = {},
): WidgetSpec => ({
  label,
  kind: "report",
  report: type,
  min,
  size,
  add: settings === undefined ? {} : { settings },
});

const OPEN_BUDGET: WidgetTarget = { href: AppRoute.Budget.href(), label: "Open budget" };

const ALL_TRANSACTIONS: WidgetTarget = {
  href: AppRoute.Register.href({ params: { account: "all" } }),
  label: "All transactions",
};

export const WIDGETS: Readonly<Record<WidgetType, WidgetSpec>> = {
  "cash-flow-card": report("cash-flow", "Cash Flow", { min: { w: 2, h: 2 } }),
  "net-worth-card": report("net-worth", "Net Worth"),
  "crossover-card": report("crossover", "Crossover Point"),
  "age-of-money-card": report("age-of-money", "Age of Money"),
  "spending-card": report("spending", "Monthly Spending"),
  "budget-analysis-card": report("budget-analysis", "Budget Analysis"),
  "balance-forecast-card": report("balance-forecast", "Balance Forecast"),
  "monte-carlo-card": report("monte-carlo", "Monte Carlo Analysis"),
  "markdown-card": {
    label: "Text",
    kind: "text",
    min: { w: 2, h: 1 },
    size: { w: 6, h: 2 },
    add: {
      about: "Your own words: a heading, a list, a reminder",
      settings: {
        content: "### Text Widget\n\nEdit this widget to change the **markdown** content.",
      },
    },
  },
  "summary-card": {
    ...report("summary", "Summary", { min: { w: 2, h: 2 }, size: SMALL }),
    fontSize: 20,
  },
  "calendar-card": report("calendar", "Calendar"),
  "formula-card": {
    ...report("formula", "Formula", {
      min: { w: 1, h: 1 },
      size: SMALL,
      settings: { formula: "=1+1" },
    }),
    fontSize: 28,
  },
  "sankey-card": report("sankey", "Sankey", { min: { w: 3, h: 3 }, size: { w: 12, h: 4 } }),
  "custom-report": {
    label: "Custom report",
    kind: "report",
    report: "custom",
    min: { w: 2, h: 1 },
    size: HALF,
  },
  "home-insight": {
    label: "This month",
    kind: "summary",
    min: { w: 3, h: 3 },
    size: HALF,
    add: { about: "Whether you are on budget, and what to look at" },
    target: OPEN_BUDGET,
  },
  "category-pace": {
    label: "Categories",
    kind: "summary",
    min: SMALL,
    size: HALF,
    add: { about: "How much of each budget is used this month" },
    target: OPEN_BUDGET,
  },
  "account-balances": {
    label: "Accounts",
    kind: "summary",
    min: SMALL,
    size: HALF,
    add: { about: "Every account’s balance and your net worth" },
    target: ALL_TRANSACTIONS,
  },
  "upcoming-transactions": {
    label: "Coming up",
    kind: "work-list",
    min: SMALL,
    size: HALF,
    add: { about: "The scheduled bills and income due next" },
    fields: [{ key: "daysAhead", label: "Days ahead", fallback: UPCOMING_DAYS, min: 1, max: 366 }],
    target: { href: AppRoute.Schedules.href(), label: "All schedules" },
  },
  "recent-transactions": {
    label: "Latest transactions",
    kind: "work-list",
    min: SMALL,
    size: HALF,
    add: { about: "The newest transactions across every account" },
    target: ALL_TRANSACTIONS,
  },
};

export const isWidgetType = (type: string): type is WidgetType => Object.hasOwn(WIDGETS, type);

export const specOf = (type: string): WidgetSpec | undefined =>
  isWidgetType(type) ? WIDGETS[type] : undefined;

export const minOf = (type: string | undefined): Size =>
  (type === undefined ? undefined : specOf(type))?.min ?? SMALL;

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
  const placed = { type, config: placementOf(spec), width: spec.size.w, height: spec.size.h };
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

interface WidgetScopes {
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
