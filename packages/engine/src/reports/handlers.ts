import type { reports } from "@reeve/contract/catalog";
import type { DomainHandlers } from "../handler.ts";
import { ageOfMoneyReport } from "./age-of-money.ts";
import { budgetAnalysisReport } from "./budget-analysis.ts";
import { calendarReport } from "./calendar.ts";
import { cashFlowReport } from "./cash-flow.ts";
import { crossoverReport } from "./crossover.ts";
import { DEFAULT_DEFINITION, runCustomReport } from "./custom.ts";
import type { Definition } from "./custom.ts";
import {
  addPageWidget,
  addWidget,
  movePageWidget,
  pageWidgets,
  copyWidget,
  createCustomReport,
  createDashboardPage,
  duplicateDashboardPage,
  repairWidget,
  reorderDashboardPages,
  setDefaultDashboard,
  updateWidgets,
  customReportOf,
  deleteCustomReport,
  deleteDashboardPage,
  listCustomReports,
  listDashboardPages,
  removeWidget,
  renameDashboardPage,
  resetDashboardPage,
  updateCustomReport,
  updateWidget,
} from "./dashboard.ts";
import {
  createSavedReport,
  updateSavedReport,
  duplicateSavedReport,
  savedReportOf,
  savedReportInfo,
  listSavedReports,
  savedReportUsage,
  deleteSavedReport,
} from "./saved-reports.ts";
import { evaluateFormula } from "./formula.ts";
import { netWorthReport } from "./net-worth.ts";
import { sankeyReport } from "./sankey.ts";
import { spendingReport, spendingTransactions } from "./spending.ts";
import { summaryReport } from "./summary.ts";
import { createTag, deleteTags, discoverTags, listTags, updateTag } from "./tags.ts";

export const reportHandlers = {
  list_saved_reports: listSavedReports,
  get_saved_report: (book, input) => savedReportInfo(book, input.id),
  create_saved_report: createSavedReport,
  update_saved_report: updateSavedReport,
  duplicate_saved_report: duplicateSavedReport,
  get_saved_report_usage: (book, input) => savedReportUsage(book, input.id),
  delete_saved_report: deleteSavedReport,
  duplicate_dashboard_page: (book, input) => duplicateDashboardPage(book, input.id, input.name),
  reorder_dashboard_pages: (book, input) => reorderDashboardPages(book, input.ids),
  set_default_dashboard: (book, input) => setDefaultDashboard(book, input.id),
  repair_widget: repairWidget,
  net_worth_report: netWorthReport,
  cash_flow_report: cashFlowReport,
  spending_report: spendingReport,
  spending_transactions: spendingTransactions,
  summary_report: summaryReport,
  calendar_report: calendarReport,
  run_custom_report: (book, { id, scope, ...fields }) => {
    const base: Definition =
      id === undefined
        ? DEFAULT_DEFINITION()
        : (({ id: _id, name: _name, ...definition }) => definition)(customReportOf(book, id));
    const saved = id === undefined ? undefined : savedReportOf(book, id).definition.scope.accounts;
    return runCustomReport(book, { ...base, ...fields }, scope ?? saved);
  },
  crossover_report: crossoverReport,
  budget_analysis_report: budgetAnalysisReport,
  sankey_report: sankeyReport,
  age_of_money_report: ageOfMoneyReport,
  evaluate_formula: evaluateFormula,

  list_custom_reports: listCustomReports,
  create_custom_report: createCustomReport,
  update_custom_report: updateCustomReport,
  delete_custom_report: (book, input) =>
    deleteCustomReport(book, input.id, input.expectedPlacementIds),

  list_dashboard_pages: listDashboardPages,
  create_dashboard_page: (book, input) => createDashboardPage(book, input.name),
  rename_dashboard_page: (book, input) => renameDashboardPage(book, input.id, input.name),
  delete_dashboard_page: (book, input) => deleteDashboardPage(book, input.id),
  reset_dashboard_page: (book, input) => resetDashboardPage(book, input.id),
  add_widget: addWidget,
  update_widget: updateWidget,
  update_widgets: (book, input) => updateWidgets(book, input.widgets),
  remove_widget: (book, input) => removeWidget(book, input.id),
  copy_widget: (book, input) => copyWidget(book, input.id, input.pageId),
  list_page_widgets: (book, input) => pageWidgets(book, input.host),
  add_page_widget: addPageWidget,
  move_page_widget: (book, input) => movePageWidget(book, input.id, input.index),

  list_tags: listTags,
  discover_tags: discoverTags,
  create_tag: createTag,
  update_tag: updateTag,
  delete_tags: (book, input) => deleteTags(book, input.ids),
} satisfies DomainHandlers<typeof reports>;
