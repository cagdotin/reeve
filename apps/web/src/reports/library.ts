import type { SavedReport, SavedReportInfo } from "@reeve/contract/catalog";
import type { IconData } from "@reeve/ui/icon";
import {
  BanknoteArrowDown,
  Calculator,
  CalendarDays,
  ChartLine,
  ChartNoAxesCombined,
  ChartPie,
  Clock,
  Dices,
  GitFork,
  LineChart,
  ShoppingBasket,
  Sigma,
  SlidersHorizontal,
  Tags,
  TrendingUp,
} from "@reeve/ui/report-icons";
import { inApp } from "#routes";

export interface ReportEntry {
  readonly to: string;
  readonly label: string;
  readonly about: string;
  readonly icon: IconData;
}

export const REPORT_LIBRARY: readonly {
  readonly label: string;
  readonly reports: readonly ReportEntry[];
}[] = [
  {
    label: "Where you stand",
    reports: [
      {
        to: inApp("/reports/net-worth"),
        label: "Net worth",
        about: "What you own minus what you owe, over time",
        icon: TrendingUp,
      },
      {
        to: inApp("/reports/age-of-money"),
        label: "Age of money",
        about: "How long money sits before it is spent",
        icon: Clock,
      },
      {
        to: inApp("/reports/balance-forecast"),
        label: "Balance forecast",
        about: "Where balances head with your schedules",
        icon: ChartLine,
      },
      {
        to: inApp("/reports/crossover"),
        label: "Crossover",
        about: "When investment income covers your spending",
        icon: ChartNoAxesCombined,
      },
      {
        to: inApp("/reports/monte-carlo"),
        label: "Monte Carlo",
        about: "How your plan holds up across many simulated futures",
        icon: Dices,
      },
    ],
  },
  {
    label: "Where it went",
    reports: [
      {
        to: inApp("/reports/spending"),
        label: "Spending",
        about: "This month against another month and your average",
        icon: BanknoteArrowDown,
      },
      {
        to: inApp("/reports/cash-flow"),
        label: "Cash flow",
        about: "Income, expenses and transfers by period",
        icon: LineChart,
      },
      {
        to: inApp("/reports/budget-analysis"),
        label: "Budget analysis",
        about: "Budgeted, spent and the balance over time",
        icon: ChartPie,
      },
      {
        to: inApp("/reports/sankey"),
        label: "Sankey",
        about: "Income flowing into groups and categories",
        icon: GitFork,
      },
      {
        to: inApp("/reports/calendar"),
        label: "Calendar",
        about: "Money in and out on each day",
        icon: CalendarDays,
      },
      {
        to: inApp("/reports/items"),
        label: "Item spending",
        about: "What you spent per product, store and item category",
        icon: ShoppingBasket,
      },
    ],
  },
  {
    label: "Make your own",
    reports: [
      {
        to: inApp("/reports/custom"),
        label: "Custom report",
        about: "Group, split and graph transactions any way",
        icon: SlidersHorizontal,
      },
      {
        to: inApp("/reports/summary"),
        label: "Summary",
        about: "One figure: a sum or an average of what matches",
        icon: Sigma,
      },
      {
        to: inApp("/reports/formula"),
        label: "Formula",
        about: "A figure from your own spreadsheet-style formula",
        icon: Calculator,
      },
      {
        to: inApp("/reports/tags"),
        label: "Tags",
        about: "Name and color the tags your notes use",
        icon: Tags,
      },
    ],
  },
];

const reportHref = (type: string, search: Readonly<Record<string, string>>) =>
  `${inApp(`/reports/${type}`)}?${new URLSearchParams(search).toString()}`;

export const savedReportHref = (type: string, id: string): string =>
  reportHref(type, { [type === "custom" ? "id" : "report"]: id });

export const widgetReportHref = (type: string, id: string): string =>
  reportHref(type, { widget: id });

const TYPES = new Map(
  REPORT_LIBRARY.flatMap(({ reports }) => reports).map((entry) => [entry.to, entry]),
);

const isReadable = (info: SavedReportInfo): info is SavedReport => "definition" in info;

interface SavedEntry extends ReportEntry {
  readonly report: SavedReport;
}

export const savedEntries = (saved: readonly SavedReportInfo[]): readonly SavedEntry[] =>
  saved
    .filter(isReadable)
    .flatMap((report): readonly SavedEntry[] => {
      const { type } = report.definition;
      const kind = TYPES.get(inApp(`/reports/${type}`));
      return kind === undefined
        ? []
        : [
            {
              to: savedReportHref(type, report.id),
              label: report.name,
              about: `Saved from ${kind.label}`,
              icon: kind.icon,
              report,
            },
          ];
    })
    .toSorted((a, b) => a.label.localeCompare(b.label));
