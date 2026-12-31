import { Api } from "@reeve/contract/api";
import type { Layer, Schema } from "effect";
import type { Command, Query } from "effect/ui";
import { UiHttpApi } from "effect/ui";
import { BookData, FRESH, refreshesBook } from "./book-data.ts";
import { ReeveClient } from "./services/ReeveClient.ts";

type Groups = (typeof Api)["groups"][keyof (typeof Api)["groups"]];
type Name = UiHttpApi.Supported<Groups, "operations">;
type Endpoint<E extends Name> = UiHttpApi.Endpoint<Groups, "operations", E>;
type Input<E extends Name> = Schema.Struct<UiHttpApi.ArgsFields<Endpoint<E>>>;
type Success<E extends Name> = Schema.Codec<UiHttpApi.Success<Endpoint<E>>>;
type Failure<E extends Name> = Schema.Codec<UiHttpApi.Error<Endpoint<E>>>;

interface Operation<E extends Name> {
  readonly operation: E;
}

interface Live<Self> {
  readonly layer: Layer.Layer<Self, never, ReeveClient>;
}

type Read<E extends Name> = Query.Service<Operation<E>, E, Input<E>, Success<E>, Failure<E>>;
type Write<E extends Name> = Command.Service<
  Operation<E>,
  E,
  Command.ArgsOf<Input<E>>,
  Success<E>,
  false,
  Failure<E>
>;

const target = { api: Api, client: ReeveClient, group: "operations" } as const;

function read<const E extends Name>(endpoint: E): Read<E> & Live<Operation<E>>;
function read(endpoint: Name) {
  return UiHttpApi.QueryService<Operation<Name>>()(endpoint, {
    ...target,
    endpoint,
    staleTime: FRESH,
    tags: [BookData],
  });
}

function write<const E extends Name>(endpoint: E): Write<E> & Live<Operation<E>>;
function write(endpoint: Name) {
  return UiHttpApi.CommandService<Operation<Name>>()(endpoint, {
    ...target,
    endpoint,
    invalidates: refreshesBook,
  });
}

export const AccountActivity = read("account_activity");
export const AgeOfMoneyReport = read("age_of_money_report");
export const BalanceForecastReport = read("balance_forecast_report");
export const BankStatus = read("bank_status");
export const BudgetAnalysisReport = read("budget_analysis_report");
export const BudgetTransactions = read("budget_transactions");
export const CalendarReport = read("calendar_report");
export const CashFlowReport = read("cash_flow_report");
export const CheapestStores = read("cheapest_stores");
export const CrossoverReport = read("crossover_report");
export const DismissedImports = read("list_dismissed_imports");
export const EvaluateFormula = read("evaluate_formula");
export const FindSchedules = read("find_schedules");
export const GetBudget = read("get_budget");
export const GetCategoryTargets = read("get_category_targets");
export const GetProduct = read("get_product");
export const GetReceipt = read("get_receipt");
export const GetSavedReport = read("get_saved_report");
export const GetSchedule = read("get_schedule");
export const GetTransaction = read("get_transaction");
export const ItemSpending = read("item_spending");
export const ListAccounts = read("list_accounts");
export const ListAliases = read("list_aliases");
export const ListBooks = read("list_books");
export const ListCategories = read("list_categories");
export const ListDashboards = read("list_dashboard_pages");
export const ListItemCategories = read("list_item_categories");
export const ListPayees = read("list_payees");
export const ListProducts = read("list_products");
export const ListReceipts = read("list_receipts");
export const ListRules = read("list_rules");
export const ListSavedReports = read("list_saved_reports");
export const ListScheduledTransactions = read("list_scheduled_transactions");
export const ListSchedules = read("list_schedules");
export const ListTags = read("list_tags");
export const ListTargets = read("list_targets");
export const ListTransactions = read("list_transactions");
export const ListUnassignedLines = read("list_unassigned_lines");
export const MonteCarloReport = read("monte_carlo_report");
export const NetWorthReport = read("net_worth_report");
export const PayeeActivity = read("payee_activity");
export const PendingRuleCategories = read("pending_rule_categories");
export const PreviewRecurrence = read("preview_recurrence");
export const PreviewRule = read("preview_rule");
export const PreviewTargets = read("preview_category_targets");
export const PriceHistory = read("product_price_history");
export const ProductActivity = read("product_activity");
export const ProductSummary = read("product_summary");
export const ReceiptActivity = read("receipt_activity");
export const RuleActivity = read("rule_activity");
export const RulesBehind = read("transaction_rules");
export const RunCustomReport = read("run_custom_report");
export const SankeyReport = read("sankey_report");
export const SavedReportUsage = read("get_saved_report_usage");
export const ScheduleActivity = read("schedule_activity");
export const SpendingReport = read("spending_report");
export const SpendingTransactions = read("spending_transactions");
export const SplitPreview = read("receipt_split_preview");
export const SuggestAccountRules = read("suggest_account_rules");
export const SuggestMatches = read("suggest_receipt_matches");
export const SuggestProducts = read("suggest_products");
export const SuggestedMerges = read("suggest_payee_merges");
export const SummaryReport = read("summary_report");
export const TransactionsWithReceipts = read("transactions_with_receipts");

export const AcceptAccountSuggestion = write("accept_account_suggestion");
export const AddAdjustment = write("add_receipt_adjustment");
export const AddLines = write("add_receipt_lines");
export const AddWidget = write("add_widget");
export const ApplyBudgetAction = write("apply_budget_action");
export const ApplyCategoryTemplates = write("apply_category_templates");
export const ApplyGroupTemplates = write("apply_group_templates");
export const ApplyReceipt = write("apply_receipt_to_transaction");
export const ApplyRuleCategories = write("apply_rule_categories");
export const ApplyRules = write("apply_rules");
export const ApplyTemplates = write("apply_templates");
export const AssignProduct = write("assign_line_product");
export const AutoMatch = write("auto_match_receipts");
export const BeginBankLink = write("begin_bank_link");
export const CleanupTemplates = write("cleanup_templates");
export const CloseAccount = write("close_account");
export const CompleteBankLink = write("complete_bank_link");
export const CompleteSchedule = write("complete_schedule");
export const CopyWidget = write("copy_widget");
export const CoverOverbudgeted = write("cover_overbudgeted");
export const CoverOverspending = write("cover_overspending");
export const CreateAccount = write("create_account");
export const CreateAlias = write("create_alias");
export const CreateBook = write("create_book");
export const CreateCategory = write("create_category");
export const CreateCategoryGroup = write("create_category_group");
export const CreateDashboard = write("create_dashboard_page");
export const CreateItemCategory = write("create_item_category");
export const CreatePayee = write("create_payee");
export const CreateProduct = write("create_product");
export const CreateReceipt = write("create_receipt");
export const CreateRule = write("create_rule");
export const CreateSavedReport = write("create_saved_report");
export const CreateSchedule = write("create_schedule");
export const CreateTag = write("create_tag");
export const CreateTransaction = write("create_transaction");
export const DeleteAdjustment = write("delete_receipt_adjustment");
export const DeleteAlias = write("delete_alias");
export const DeleteBook = write("delete_book");
export const DeleteCategory = write("delete_category");
export const DeleteCategoryGroup = write("delete_category_group");
export const DeleteCustomReport = write("delete_custom_report");
export const DeleteDashboard = write("delete_dashboard_page");
export const DeleteItemCategory = write("delete_item_category");
export const DeleteLines = write("delete_receipt_lines");
export const DeletePayees = write("delete_payees");
export const DeletePhoto = write("delete_receipt_photo");
export const DeleteReceipt = write("delete_receipt");
export const DeleteRules = write("delete_rules");
export const DeleteSchedule = write("delete_schedule");
export const DeleteTags = write("delete_tags");
export const DeleteTransactions = write("delete_transactions");
export const DiscoverTags = write("discover_tags");
export const DismissAccountSuggestion = write("dismiss_account_suggestion");
export const DuplicateDashboard = write("duplicate_dashboard_page");
export const HoldForNextMonth = write("hold_for_next_month");
export const ImportTransactions = write("import_transactions");
export const KeepPayeesApart = write("keep_payees_apart");
export const LinkPayment = write("link_receipt_payment");
export const MakeTransfer = write("make_transfer");
export const MergePayees = write("merge_payees");
export const MergeProducts = write("merge_products");
export const MergeTransactions = write("merge_transactions");
export const MoveBudget = write("move_budget");
export const MoveCategory = write("move_category");
export const MoveCategoryGroup = write("move_category_group");
export const MoveItemCategory = write("move_item_category");
export const OverwriteTemplates = write("overwrite_templates");
export const PostSchedule = write("post_schedule_transaction");
export const ReconcileAccount = write("reconcile_account");
export const Redo = write("redo");
export const RejectAlias = write("reject_alias");
export const RemoveBankConnection = write("remove_bank_connection");
export const RemoveBankCredentials = write("remove_bank_credentials");
export const RemoveWidget = write("remove_widget");
export const RenameDashboard = write("rename_dashboard_page");
export const ReopenAccount = write("reopen_account");
export const ReorderDashboards = write("reorder_dashboard_pages");
export const ReorderLines = write("reorder_receipt_lines");
export const ResetDashboard = write("reset_dashboard_page");
export const ResetHold = write("reset_hold");
export const RestoreDismissedImports = write("restore_dismissed_imports");
export const RestoreSchedule = write("restore_schedule");
export const SetBankCredentials = write("set_bank_credentials");
export const SetBudget = write("set_budget");
export const SetCarryover = write("set_carryover");
export const SetCategoryTargets = write("set_category_targets");
export const SetDefaultBook = write("set_default_book");
export const SetDefaultDashboard = write("set_default_dashboard");
export const SetNote = write("set_note");
export const SkipScheduleDate = write("skip_schedule_date");
export const Undo = write("undo");
export const UnlinkBankAccount = write("unlink_bank_account");
export const UnlinkPayment = write("unlink_receipt_payment");
export const UpdateAccount = write("update_account");
export const UpdateAdjustment = write("update_receipt_adjustment");
export const UpdateBook = write("update_book");
export const UpdateCategory = write("update_category");
export const UpdateCategoryGroup = write("update_category_group");
export const UpdateItemCategory = write("update_item_category");
export const UpdateLine = write("update_receipt_line");
export const UpdatePayee = write("update_payee");
export const UpdateProduct = write("update_product");
export const UpdateReceipt = write("update_receipt");
export const UpdateRule = write("update_rule");
export const UpdateSavedReport = write("update_saved_report");
export const UpdateSchedule = write("update_schedule");
export const UpdateTag = write("update_tag");
export const UpdateTransaction = write("update_transaction");
export const UpdateTransactions = write("update_transactions");
export const UpdateWidget = write("update_widget");
