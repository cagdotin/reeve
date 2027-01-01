import { accounts } from "./catalog/accounts.ts";
import { bank } from "./catalog/bank.ts";
import { books } from "./catalog/books.ts";
import { budget } from "./catalog/budget.ts";
import { categories } from "./catalog/categories.ts";
import { imports } from "./catalog/imports.ts";
import { products } from "./catalog/products.ts";
import { projections } from "./catalog/projections.ts";
import { receipts } from "./catalog/receipts.ts";
import { reportRuns } from "./catalog/report-runs.ts";
import { reports } from "./catalog/reports.ts";
import { rules } from "./catalog/rules.ts";
import { schedules } from "./catalog/schedules.ts";
import { templates } from "./catalog/templates.ts";
import { transactions } from "./catalog/transactions.ts";
import type { Operation } from "./operation.ts";
import { FEATURES } from "./features.ts";
import { Schema } from "effect";

export {
  AccountScopeFields,
  BookField,
  DEFAULT_BOOK,
  CLI_ANNOTATION,
  CliField,
  FileSuccess,
  INPUT_PARSE_OPTIONS,
  IdField,
  checkInput,
  cli,
  inBook,
  inOneBook,
  jsonCodecOf,
  pathParams,
  successSchemaOf,
} from "./operation.ts";

export type { CliCommand, Http, Operation, OperationInput } from "./operation.ts";

export {
  AccountSuggestion,
  BankAccountOffer,
  BankConnection,
  BankInfo,
  BankLink,
  BankLinkStatus,
  BankStatus,
  BankSyncResult,
  DismissedImport,
  bank,
} from "./catalog/bank.ts";

export {
  ImportDateFormat,
  ImportFileType,
  ImportMapping,
  ImportOutcome,
  ImportPreview,
  ImportPreviewRow,
  ImportResult,
  ImportRow,
  ImportRowError,
  ImportStatus,
  imports,
} from "./catalog/imports.ts";

export {
  BalanceForecastReport,
  ForecastGranularity,
  ForecastSeries,
  MonteCarloReport,
  monteCarloPlanFields,
  projections,
} from "./catalog/projections.ts";

export { ReportRun, reportRuns } from "./catalog/report-runs.ts";

export {
  ItemCategory,
  LastPrice,
  PricePoint,
  Product,
  ProductActivity,
  ProductAlias,
  ProductAliasInput,
  ProductDetail,
  ProductKind,
  ProductMover,
  ProductOverview,
  ProductStore,
  ProductSuggestion,
  ProductSummary,
} from "./catalog/products.ts";

export { ReceiptUnit } from "./catalog/purchase-fields.ts";

export {
  AdjustmentKind,
  MatchCandidate,
  RECEIPT_CHECKS,
  RECEIPT_SORTS,
  Receipt,
  ReceiptAdjustment,
  ReceiptAdjustmentChange,
  ReceiptAdjustmentInput,
  ReceiptInput,
  ReceiptInputFields,
  ReceiptLine,
  ReceiptLineChange,
  ReceiptLineInput,
  ReceiptOverview,
  ReceiptPayment,
  ReceiptPaymentInput,
  ReceiptPhoto,
  ReceiptStatus,
  ReceiptSummary,
  ReceiptWarning,
  SplitPreview,
} from "./catalog/receipts.ts";

export type { ReceiptCheck, ReceiptSort } from "./catalog/receipts.ts";

export {
  AccountScope,
  AgeOfMoneyGranularity,
  AgeOfMoneyReport,
  AverageRange,
  BalanceType,
  BudgetAnalysisReport,
  CalendarReport,
  CashFlowReport,
  ConditionsOp,
  CrossoverReport,
  CustomReport,
  CustomReportResult,
  DashboardPage,
  DateRange,
  FormulaQuery,
  FormulaResult,
  GroupBy,
  LocalPlacementConfig,
  MonthOrDay,
  NetWorthReport,
  PageHost,
  PageWidgets,
  PersistedReportCondition,
  PlacementPresentation,
  PlacementScope,
  ReportCondition,
  ReportGroup,
  ReportInterval,
  ReportPlacementConfig,
  SankeyLayer,
  SankeyReport,
  SankeySort,
  SavedReport,
  SavedReportDefinition,
  SavedReportInfo,
  SortBy,
  SpendingReport,
  SummaryContent,
  SummaryReport,
  Tag,
  TagScope,
  TimeFrame,
  TimeFrameMode,
  Widget,
  WidgetConfig,
  WidgetType,
  filterFields,
  localWidgetSettings,
  reportSettings,
  reports,
  scopeField,
} from "./catalog/reports.ts";

export type { ReportType } from "./catalog/reports.ts";

export {
  Rule,
  RuleAction,
  RuleActivity,
  RuleChange,
  RuleCondition,
  RuleConditionsOp,
  RuleField,
  RuleOp,
  RuleOverview,
  RuleSetField,
  RuleStage,
  ScheduledRule,
  SavedRule,
  TransactionRules,
  rules,
} from "./catalog/rules.ts";

export {
  DiscoveredSchedule,
  Forecast,
  ForecastPoint,
  ForecastTransaction,
  Recurrence,
  Schedule,
  ScheduleActivity,
  ScheduleAmount,
  ScheduleOverview,
  ScheduleStatus,
  ScheduledTransaction,
  schedules,
} from "./catalog/schedules.ts";

export {
  CategoryTargets,
  CleanupApplied,
  LeftoverSchema,
  TargetPreview,
  TargetSchema,
  TemplateCheck,
  TemplatesApplied,
  templates,
} from "./catalog/templates.ts";

export const purchases = { ...receipts, ...products } satisfies Record<string, Operation>;

export const catalog = {
  ...books,
  ...accounts,
  ...categories,
  ...transactions,
  ...budget,
  ...rules,
  ...schedules,
  ...imports,
  ...bank,
  ...reports,
  ...projections,
  ...reportRuns,
  ...templates,
  ...purchases,
} satisfies Record<string, Operation>;

const purchasesOperations = new Set(Object.keys(purchases));

export const isOperationEnabled = (name: string): boolean =>
  FEATURES.purchases || !purchasesOperations.has(name);

export const availableCatalog = (): Record<string, Operation> => {
  const operations: Record<string, Operation> = Object.fromEntries(
    Object.entries(catalog).filter(([name]) => isOperationEnabled(name)),
  );
  if (!FEATURES.purchases) {
    const { autoApplyReceipts: _frozen, ...fields } = books.update_book.input.fields;
    operations.update_book = { ...books.update_book, input: Schema.Struct(fields) };
  }
  return operations;
};

export type Catalog = typeof catalog;

export type OperationName = keyof Catalog;
