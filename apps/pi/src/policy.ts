import type { JsonValue } from "@earendil-works/pi-roam/v1";

export type Rule = "read" | "write" | "ask" | "machine" | "secret";

const READS = [
  "account_activity",
  "age_of_money_report",
  "balance_forecast_report",
  "bank_status",
  "budget_analysis_report",
  "budget_transactions",
  "calendar_report",
  "cash_flow_report",
  "check_book",
  "check_templates",
  "crossover_report",
  "evaluate_formula",
  "export_transactions",
  "find_schedules",
  "forecast_balances",
  "get_book",
  "get_budget",
  "get_category_targets",
  "get_rule",
  "get_saved_report",
  "get_schedule",
  "get_transaction",
  "list_accounts",
  "list_banks",
  "list_books",
  "list_categories",
  "list_custom_reports",
  "list_dashboard_pages",
  "list_dismissed_imports",
  "list_ledger_accounts",
  "list_page_widgets",
  "list_payees",
  "list_rules",
  "list_saved_reports",
  "list_schedule_dates",
  "list_scheduled_transactions",
  "list_schedules",
  "list_tags",
  "list_targets",
  "list_transactions",
  "monte_carlo_report",
  "net_worth_report",
  "payee_activity",
  "pending_rule_categories",
  "preview_category_targets",
  "preview_import",
  "preview_recurrence",
  "preview_rule",
  "rule_activity",
  "run_custom_report",
  "run_rules",
  "run_saved_report",
  "sankey_report",
  "schedule_activity",
  "spending_report",
  "spending_transactions",
  "suggest_account_rules",
  "suggest_payee_merges",
  "summary_report",
  "transaction_rules",
] as const;

const UNDOABLE_WRITES = [
  "accept_account_suggestion",
  "add_page_widget",
  "add_widget",
  "apply_budget_action",
  "apply_category_templates",
  "apply_group_templates",
  "apply_rule_categories",
  "apply_templates",
  "categorize_transactions",
  "cleanup_templates",
  "close_account",
  "complete_schedule",
  "copy_widget",
  "cover_overbudgeted",
  "cover_overspending",
  "create_account",
  "create_category",
  "create_category_group",
  "create_custom_report",
  "create_dashboard_page",
  "create_journal_entry",
  "create_payee",
  "create_payee_rename_rule",
  "create_rule",
  "create_saved_report",
  "create_schedule",
  "create_tag",
  "create_transaction",
  "discover_tags",
  "dismiss_account_suggestion",
  "duplicate_dashboard_page",
  "duplicate_saved_report",
  "duplicate_transactions",
  "hold_for_next_month",
  "import_transactions",
  "keep_payees_apart",
  "move_account",
  "move_budget",
  "move_category",
  "move_category_group",
  "move_page_widget",
  "overwrite_templates",
  "post_schedule_transaction",
  "reconcile_account",
  "rename_dashboard_page",
  "reopen_account",
  "reorder_dashboard_pages",
  "repair_widget",
  "reset_hold",
  "restore_dismissed_imports",
  "restore_schedule",
  "run_schedules",
  "set_budget",
  "set_carryover",
  "set_category_targets",
  "set_default_dashboard",
  "set_note",
  "skip_schedule_date",
  "undo",
  "update_account",
  "update_book",
  "update_category",
  "update_category_group",
  "update_custom_report",
  "update_payee",
  "update_rule",
  "update_saved_report",
  "update_schedule",
  "update_tag",
  "update_transaction",
  "update_transactions",
  "update_widget",
  "update_widgets",
] as const;

const DELETES_MERGES_AND_BANKS = [
  "apply_rules",
  "begin_bank_link",
  "complete_bank_link",
  "create_book",
  "delete_account",
  "delete_category",
  "delete_category_group",
  "delete_custom_report",
  "delete_dashboard_page",
  "delete_payees",
  "delete_rules",
  "delete_saved_report",
  "delete_schedule",
  "delete_tags",
  "delete_transactions",
  "link_bank_account",
  "make_transfer",
  "merge_payees",
  "merge_transactions",
  "redo",
  "remove_bank_connection",
  "remove_widget",
  "reset_dashboard_page",
  "set_default_book",
  "sync_bank_accounts",
  "unlink_bank_account",
] as const;

const FILES_AND_WHOLE_BOOKS = ["delete_book", "export_book", "restore_book"] as const;

const BANK_SECRETS = ["remove_bank_credentials", "set_bank_credentials"] as const;

const ruled = (names: readonly string[], rule: Rule) => names.map((name) => [name, rule] as const);

export const POLICY: ReadonlyMap<string, Rule> = new Map([
  ...ruled(READS, "read"),
  ...ruled(UNDOABLE_WRITES, "write"),
  ...ruled(DELETES_MERGES_AND_BANKS, "ask"),
  ...ruled(FILES_AND_WHOLE_BOOKS, "machine"),
  ...ruled(BANK_SECRETS, "secret"),
]);

export type OperationInput = Readonly<Record<string, JsonValue>>;

const MAY_NAME_A_FILE: ReadonlySet<string> = new Set(["import_transactions", "preview_import"]);

const given = (input: OperationInput, name: string) => (input[name] ?? null) !== null;

const switchesTheBankOn = (operation: string, input: OperationInput) =>
  operation === "update_book" && given(input, "bankAutoSync");

export const ruleOf = (operation: string, input: OperationInput): Rule | undefined => {
  if (MAY_NAME_A_FILE.has(operation) && given(input, "path")) {
    return "machine";
  }
  return switchesTheBankOn(operation, input) ? "ask" : POLICY.get(operation);
};

export type Right = "read" | "write" | "manage";

const RIGHTS: Readonly<Record<Rule, Right>> = {
  read: "read",
  write: "write",
  ask: "write",
  machine: "manage",
  secret: "manage",
};

export const rightFor = (operation: string, input: OperationInput): Right | undefined => {
  const rule = ruleOf(operation, input);
  return rule === undefined ? undefined : RIGHTS[rule];
};

export type Verdict =
  | { readonly kind: "free" }
  | { readonly kind: "ask" }
  | { readonly kind: "refused"; readonly why: string };

const FREE: Verdict = { kind: "free" };

const ASK: Verdict = { kind: "ask" };

const refused = (why: string): Verdict => ({ kind: "refused", why });

const VERDICTS: Readonly<Record<Rule, Verdict>> = {
  read: FREE,
  write: FREE,
  ask: ASK,
  machine: ASK,
  secret: refused("Bank credentials are the owner's: they set them in reeve's Settings."),
};

const hasCategory = (lines: JsonValue | undefined) =>
  Array.isArray(lines) &&
  lines.some((line) => line instanceof Object && "category" in line && line.category !== null);

const WRITES_A_CATEGORY: ReadonlySet<string> = new Set([
  "create_transaction",
  "update_transaction",
  "update_transactions",
]);

const INSTEAD = new Map(
  Object.entries({
    create_transaction:
      "A category here would teach reeve a rule. Create the transaction without one, then give it its category with categorize_transactions. Split lines with categories are a person's to enter.",
    update_transaction:
      "A category here would teach reeve a rule. Use categorize_transactions. Split lines with categories are a person's to enter.",
    update_transactions: "A category here would teach reeve a rule. Use categorize_transactions.",
    import_transactions:
      "Categories in an import can teach reeve rules. Read the file with preview_import, import its rows without category, then use categorize_transactions.",
  }),
);

const teachesACategory = (operation: string, input: OperationInput) =>
  operation === "import_transactions"
    ? !Array.isArray(input.rows) || hasCategory(input.rows)
    : WRITES_A_CATEGORY.has(operation) && (given(input, "category") || hasCategory(input.splits));

export const verdictFor = (operation: string, input: OperationInput): Verdict => {
  if (operation === "undo") {
    return refused("Use the undo tool: it takes back only this session's own latest change.");
  }
  if (teachesACategory(operation, input)) {
    return refused(
      INSTEAD.get(operation) ?? "Use categorize_transactions: it teaches reeve no rule.",
    );
  }
  const rule = ruleOf(operation, input);
  return rule === undefined
    ? refused(`reeve in Pi has no rule for ${operation}, so agents may not use it.`)
    : VERDICTS[rule];
};

export const usually = (operation: string): Verdict => {
  const rule = POLICY.get(operation);
  return rule === undefined || operation === "undo" ? verdictFor(operation, {}) : VERDICTS[rule];
};
