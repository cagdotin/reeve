import type { SavedReportInfo } from "@reeve/contract/catalog";
import type { SearchChoice } from "@reeve/ui-next/search-select";
import { AppRoute } from "#routes";
import type { AppRouteValue } from "#routes";
import { REPORT_LIBRARY, savedReportHref } from "./library.ts";

const ALL_REPORTS: SearchChoice = {
  value: AppRoute.Reports.href(),
  label: "All reports",
  about: "Every report and report tool",
};

const LIBRARY = REPORT_LIBRARY.flatMap(({ reports }) => reports);

const isCustom = AppRoute.isAnyOf(["ReportCustom"]);

const isSavedReport = AppRoute.isAnyOf([
  "ReportAgeOfMoney",
  "ReportBalanceForecast",
  "ReportBudgetAnalysis",
  "ReportCalendar",
  "ReportCashFlow",
  "ReportCrossover",
  "ReportFormula",
  "ReportMonteCarlo",
  "ReportNetWorth",
  "ReportSankey",
  "ReportSpending",
  "ReportSummary",
]);

export const reportAt = (route: AppRouteValue): string => {
  const path = AppRoute.printPath(route);

  if (isCustom(route) && route.search.id !== undefined) {
    return savedReportHref("custom", route.search.id);
  }

  return isSavedReport(route) && route.search.report !== undefined
    ? savedReportHref(path.replace("/reports/", ""), route.search.report)
    : path;
};

const savedChoices = (saved: readonly SavedReportInfo[]): readonly SearchChoice[] =>
  saved
    .flatMap((report): readonly SearchChoice[] => {
      if (!("definition" in report)) {
        return [];
      }

      const kind = LIBRARY.find(({ to }) => to === `/reports/${report.definition.type}`);

      return kind === undefined
        ? []
        : [
            {
              value: savedReportHref(report.definition.type, report.id),
              label: report.name,
              group: "Saved reports",
              hint: kind.label,
              about: kind.about,
            },
          ];
    })
    .toSorted((a, b) => a.label.localeCompare(b.label));

export const reportChoices = (saved: readonly SavedReportInfo[]): readonly SearchChoice[] => [
  ALL_REPORTS,
  ...savedChoices(saved),
  ...REPORT_LIBRARY.flatMap((group) =>
    group.reports.map(({ about, label, to }) => ({ value: to, label, about, group: group.label })),
  ),
];
