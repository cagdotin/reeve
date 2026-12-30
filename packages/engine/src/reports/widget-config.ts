import { DateTime, Option, Schema, Predicate } from "effect";
import {
  SavedReportDefinition,
  PersistedReportCondition,
  ReportPlacementConfig,
  localWidgetSettings,
  PlacementScope,
  PlacementPresentation,
  reportSettings,
} from "@reeve/contract/catalog";
import type { ReportType, WidgetConfig } from "@reeve/contract/catalog";
import { FEATURES } from "@reeve/contract/features";
import { followsScope, SCOPED_REPORTS } from "@reeve/contract/rules";
import { eq } from "drizzle-orm";
import { invalid, notFound } from "../book.ts";
import type { Book } from "../book.ts";
import * as t from "../db/schema.ts";
import type { Definition } from "./custom.ts";
import { whereOf } from "./lines.ts";

export const reportCards = {
  "net-worth-card": "net-worth",
  "cash-flow-card": "cash-flow",
  "spending-card": "spending",
  "summary-card": "summary",
  "calendar-card": "calendar",
  "crossover-card": "crossover",
  "budget-analysis-card": "budget-analysis",
  "sankey-card": "sankey",
  "age-of-money-card": "age-of-money",
  "balance-forecast-card": "balance-forecast",
  "formula-card": "formula",
  "custom-report": "custom",
  "monte-carlo-card": "monte-carlo",
} as const satisfies Record<string, ReportType>;

export const reportLabels: Record<ReportType, string> = {
  "net-worth": "Net Worth",
  "cash-flow": "Cash Flow",
  spending: "Monthly Spending",
  summary: "Summary",
  calendar: "Calendar",
  crossover: "Crossover Point",
  "budget-analysis": "Budget Analysis",
  sankey: "Sankey",
  "age-of-money": "Age of Money",
  "balance-forecast": "Balance Forecast",
  formula: "Formula",
  custom: "Custom report",
  "monte-carlo": "Monte Carlo Analysis",
};

const isReportCard = (type: string): type is keyof typeof reportCards =>
  Object.hasOwn(reportCards, type);

const isLocalWidget = (type: string): type is keyof typeof localWidgetSettings =>
  Object.hasOwn(localWidgetSettings, type);

export const reportTypeOf = (type: string): ReportType | undefined =>
  isReportCard(type) ? reportCards[type] : undefined;

const NO_FIELDS: Schema.JsonObject = {};

const isJsonList = (value: Schema.Json | undefined): value is Schema.JsonArray =>
  Array.isArray(value);

const isJsonObject = (value: Schema.Json | undefined): value is Schema.JsonObject =>
  Predicate.isObject(value);

export const recordOf = (value: Schema.Json | undefined): Schema.JsonObject =>
  isJsonObject(value) ? value : NO_FIELDS;

export const parseJson = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Json));

const checked = <A>(decode: () => A): A => {
  try {
    return decode();
  } catch (error) {
    return invalid(`Invalid report or widget configuration: ${String(error)}`);
  }
};

const STRICT = { onExcessProperty: "error" } as const;

const PURCHASE_KEY = /^(?:purchase|receipt|product|itemCategory)(?:Id|Ids|Type)?$/iu;

const PURCHASE_TYPE = /purchase|receipt|product|items|item[-_]/iu;

const NAMING_KEYS = new Set(["type", "reportType", "path", "route"]);

export const frozenContent = (type: string, value: Schema.Json | undefined): boolean => {
  if (FEATURES.purchases) {
    return false;
  }

  if (/purchase|receipt|product|item[-_ ]?(?:spending|report|price|category)/iu.test(type)) {
    return true;
  }

  if (Predicate.isString(value)) {
    try {
      return frozenContent("", parseJson(value));
    } catch {
      return false;
    }
  }

  if (isJsonList(value)) {
    return value.some((entry) => frozenContent("", entry));
  }

  return Object.entries(recordOf(value)).some(
    ([key, entry]) =>
      PURCHASE_KEY.test(key) ||
      (NAMING_KEYS.has(key) && Predicate.isString(entry) && PURCHASE_TYPE.test(entry)) ||
      frozenContent("", entry),
  );
};

interface NamedAccounts {
  readonly mode: string;
  readonly ids?: readonly string[];
}

export const validateAccountScope = (book: Book, scope: NamedAccounts): void => {
  if (scope.mode !== "selected") {
    return;
  }

  const ids = scope.ids ?? [];

  if (new Set(ids).size !== ids.length) {
    invalid("Account scope must contain distinct account ids");
  }

  for (const id of ids) {
    const account =
      book.db.select().from(t.accounts).where(eq(t.accounts.id, id)).get() ??
      notFound("account", id);

    if (account.type !== "asset" && account.type !== "liability") {
      invalid("Scope requires asset or liability accounts");
    }
  }
};

const validDay = (value: string) =>
  value.length === 7 ||
  Option.exists(
    DateTime.make(`${value}T00:00:00Z`),
    (date) => DateTime.formatIso(date).slice(0, 10) === value,
  );

const decodeConditions = Schema.decodeUnknownSync(Schema.Array(PersistedReportCondition));

const decodeAmountRange = Schema.decodeUnknownSync(
  Schema.Struct({ num1: Schema.Int, num2: Schema.Int }),
);

const AMOUNT_FIELDS = new Set(["amount", "amount_inflow", "amount_outflow"]);

const STATE_FIELDS = new Set(["cleared", "reconciled", "transfer"]);

type StoredCondition = typeof PersistedReportCondition.Type;

const validateAmount = ({ op, value }: StoredCondition) => {
  if (op === "isbetween") {
    checked(() => decodeAmountRange(value, STRICT));
  } else if (!Predicate.isNumber(value) || !Number.isSafeInteger(value)) {
    invalid("Amount filters require integer minor units");
  }
};

const validateCondition = (condition: StoredCondition) => {
  const { field, op, value } = condition;

  if (op === "onBudget" || op === "offBudget") {
    if (field !== "account") {
      invalid("Budget membership filters require the account field");
    }
  } else if (AMOUNT_FIELDS.has(field)) {
    validateAmount(condition);
  } else if (STATE_FIELDS.has(field)) {
    if (!Predicate.isBoolean(value)) {
      invalid("State filters require a boolean");
    }
  } else if (isJsonList(value)) {
    if (
      !["oneOf", "notOneOf"].includes(op) ||
      !value.every((entry) => entry === null || Predicate.isString(entry))
    ) {
      invalid("List filters require strings or ids");
    }
  } else if (value !== undefined && value !== null && !Predicate.isString(value)) {
    invalid("This filter requires a string or id");
  }
};

const validateConditions = (value: Schema.Json): void => {
  if (isJsonList(value)) {
    for (const entry of value) {
      validateConditions(entry);
    }

    return;
  }

  for (const [key, child] of Object.entries(recordOf(value))) {
    if ((key === "conditions" || key === "divisorConditions") && isJsonList(child)) {
      const conditions = checked(() => decodeConditions(child, STRICT));

      for (const condition of conditions) {
        validateCondition(condition);
      }

      whereOf(conditions, "and");
    } else {
      validateConditions(child);
    }
  }
};

type BalanceForecastSettings = (typeof reportSettings)["balance-forecast"]["Type"];

type MonteCarloSettings = (typeof reportSettings)["monte-carlo"]["Type"];

type CrossoverSettings = (typeof reportSettings)["crossover"]["Type"];

const validateForecast = (book: Book, { accounts, series }: BalanceForecastSettings) => {
  for (const ids of [accounts, ...(series ?? []).map((line) => line.accounts)]) {
    if (ids !== undefined) {
      validateAccountScope(book, { mode: "selected", ids });
    }
  }
};

const validateMonteCarlo = (book: Book, { pots }: MonteCarloSettings) => {
  for (const pot of pots ?? []) {
    if (pot.accountId !== undefined && pot.accountId !== null) {
      validateAccountScope(book, { mode: "selected", ids: [pot.accountId] });
    }
  }
};

const validateCrossoverNames = (book: Book, settings: CrossoverSettings) => {
  validateAccountScope(book, { mode: "selected", ids: settings.incomeAccountIds ?? [] });

  for (const id of settings.expenseCategoryIds ?? []) {
    const category =
      book.db.select().from(t.accounts).where(eq(t.accounts.id, id)).get() ??
      notFound("category", id);

    if (category.type !== "expense") {
      invalid("Crossover expense categories must be expense accounts");
    }
  }
};

const validateCrossoverRates = (settings: CrossoverSettings) => {
  const { safeWithdrawalRate: rate, expenseAdjustmentFactor: factor } = settings;

  if (rate !== undefined && (rate <= 0 || rate > 1)) {
    invalid("Withdrawal rate must be greater than zero and at most one");
  }

  if (factor !== undefined && factor < 0) {
    invalid("Expense adjustment cannot be negative");
  }
};

const validateDates = (settings: Schema.JsonObject) => {
  const frame = recordOf(settings.timeFrame);

  const spans = [
    [frame.start, frame.end],
    [settings.startDate, settings.endDate],
  ];

  for (const day of spans.flat()) {
    if (Predicate.isString(day) && !validDay(day)) {
      invalid("Invalid calendar date");
    }
  }

  for (const [start, end] of spans) {
    if (Predicate.isString(start) && Predicate.isString(end) && start > end) {
      invalid("The start must not follow the end");
    }
  }
};

const validateNames = (book: Book, definition: SavedReportDefinition) => {
  if (definition.type === "balance-forecast") {
    validateForecast(book, definition.settings);
  } else if (definition.type === "monte-carlo") {
    validateMonteCarlo(book, definition.settings);
  } else if (definition.type === "crossover") {
    validateCrossoverNames(book, definition.settings);
  }
};

const decodeDefinition = Schema.decodeUnknownSync(SavedReportDefinition);

export type DraftSettings = SavedReportDefinition["settings"] | Partial<Definition>;

export interface DraftDefinition {
  readonly version: 1;
  readonly type: ReportType;
  readonly settings: DraftSettings;
  readonly scope: SavedReportDefinition["scope"];
}

export const parseDefinition = (draft: DraftDefinition): SavedReportDefinition =>
  checked(() => decodeDefinition(draft, STRICT));

export const validateDefinition = (book: Book, draft: DraftDefinition): SavedReportDefinition => {
  const definition = parseDefinition(draft);
  validateAccountScope(book, definition.scope.accounts);
  validateConditions(definition.settings);

  if (definition.scope.accounts.mode !== "all" && !followsScope(definition)) {
    invalid("This report does not follow accounts, so it cannot have an account scope");
  }

  validateNames(book, definition);
  validateDates(recordOf(definition.settings));

  if (
    definition.type === "custom" &&
    definition.settings.groupBy === "Tag" &&
    definition.settings.balanceType === "Budgeted"
  ) {
    invalid("Budgeted reports cannot be split by tags.");
  }

  if (definition.type === "crossover") {
    validateCrossoverRates(definition.settings);
  }

  return definition;
};

export const defaultConfig = (): WidgetConfig => ({
  version: 1,
  title: null,
  presentation: {},
  scope: { accounts: { mode: "inherit" } },
});

const localConfigFields = {
  version: Schema.Literal(1),
  title: Schema.NullOr(Schema.String),
  presentation: PlacementPresentation,
};

const decodeLocalConfig = {
  "home-insight": Schema.decodeUnknownSync(
    Schema.Struct({
      ...localConfigFields,
      settings: localWidgetSettings["home-insight"],
      scope: PlacementScope,
    }),
  ),
  "category-pace": Schema.decodeUnknownSync(
    Schema.Struct({
      ...localConfigFields,
      settings: localWidgetSettings["category-pace"],
      scope: PlacementScope,
    }),
  ),
  "account-balances": Schema.decodeUnknownSync(
    Schema.Struct({
      ...localConfigFields,
      settings: localWidgetSettings["account-balances"],
      scope: PlacementScope,
    }),
  ),
  "upcoming-transactions": Schema.decodeUnknownSync(
    Schema.Struct({
      ...localConfigFields,
      settings: localWidgetSettings["upcoming-transactions"],
      scope: PlacementScope,
    }),
  ),
  "recent-transactions": Schema.decodeUnknownSync(
    Schema.Struct({
      ...localConfigFields,
      settings: localWidgetSettings["recent-transactions"],
      scope: PlacementScope,
    }),
  ),
  "markdown-card": Schema.decodeUnknownSync(
    Schema.Struct({ ...localConfigFields, settings: localWidgetSettings["markdown-card"] }),
  ),
};

const decodeReportConfig = Schema.decodeUnknownSync(ReportPlacementConfig);

const decodeConfig = (type: string, value: Schema.Json): WidgetConfig => {
  if (isReportCard(type)) {
    return checked(() => decodeReportConfig(value, STRICT));
  }

  return isLocalWidget(type)
    ? checked(() => decodeLocalConfig[type](value, STRICT))
    : invalid("Unsupported widget type");
};

export const validateConfig = (book: Book, type: string, value: Schema.Json): WidgetConfig => {
  const reportType = reportTypeOf(type);
  const config = decodeConfig(type, value);

  if (
    config.presentation.fontSize !== undefined &&
    type !== "summary-card" &&
    type !== "formula-card"
  ) {
    invalid("Font size is only supported by summary and formula widgets");
  }

  if ("scope" in config && config.scope?.accounts.mode === "fixed") {
    if (reportType === undefined || !SCOPED_REPORTS.has(reportType)) {
      invalid("Only a report that follows accounts can have a fixed account scope");
    }

    validateAccountScope(book, config.scope.accounts.value);
  }

  return config;
};

const contentOf = (content: string): Schema.JsonObject => {
  const { fontSize: _fontSize, ...rest } = recordOf(parseJson(content));

  return rest;
};

export const legacySettings = (type: ReportType, meta: Schema.JsonObject) => {
  const { name: _name, fontSize: _fontSize, ...fields } = meta;

  const settings =
    type === "summary" && Predicate.isString(fields.content)
      ? { ...fields, content: contentOf(fields.content) }
      : fields;

  return Schema.decodeUnknownSync(reportSettings[type])(settings, { onExcessProperty: "ignore" });
};

export const same = (left: Schema.Json | undefined, right: Schema.Json | undefined): boolean => {
  if (Object.is(left, right)) {
    return true;
  }

  if (isJsonList(left) && isJsonList(right)) {
    return left.length === right.length && left.every((v, i) => same(v, right[i]));
  }

  if (isJsonObject(left) && isJsonObject(right)) {
    const entries = Object.entries(left);

    return (
      entries.length === Object.keys(right).length &&
      entries.every(([key, value]) => Object.hasOwn(right, key) && same(value, right[key]))
    );
  }

  return false;
};
