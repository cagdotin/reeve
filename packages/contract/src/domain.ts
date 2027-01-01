import { Predicate, Schema, SchemaAST, SchemaTransformation } from "effect";
import { BankError } from "./errors/bank-error.ts";
import { BookNotFound } from "./errors/book-not-found.ts";
import { InvalidRequest } from "./errors/invalid-request.ts";
import { NotFound } from "./errors/not-found.ts";
import { RouteNotFound } from "./errors/route-not-found.ts";
import { ServerMismatch } from "./errors/server-mismatch.ts";
import { ServerUnavailable } from "./errors/server-unavailable.ts";
import { StorageError } from "./errors/storage-error.ts";
import { BUDGET_TYPES, FULL_YEAR_NEEDED, hasFullYear, isCalendarDay } from "./rules.ts";

const DaySchema = Schema.String.pipe(
  Schema.check(
    Schema.makeFilter((value: string) => isCalendarDay(value), {
      message: "Use a date such as 2026-11-01",
    }),
  ),
).annotate({ description: "A calendar day, `YYYY-MM-DD`." });

export type Day = typeof DaySchema.Type;

export { DaySchema as Day };

const fullYear = Schema.makeFilter(hasFullYear, { message: FULL_YEAR_NEEDED });

const EnteredDaySchema = DaySchema.pipe(Schema.check(fullYear)).annotate({
  description: "A calendar day to store, `YYYY-MM-DD`, its year 1000 or later.",
});

export type EnteredDay = typeof EnteredDaySchema.Type;

export { EnteredDaySchema as EnteredDay };

const MonthSchema = Schema.String.pipe(
  Schema.check(
    Schema.isPattern(/^\d{4}-(?:0[1-9]|1[0-2])$/u, { message: "Use a month such as 2026-11" }),
  ),
).annotate({ description: "A month, `YYYY-MM`." });

export type Month = typeof MonthSchema.Type;

export { MonthSchema as Month };

const EnteredMonthSchema = MonthSchema.pipe(Schema.check(fullYear)).annotate({
  description: "A month to budget, `YYYY-MM`, its year 1000 or later.",
});

export type EnteredMonth = typeof EnteredMonthSchema.Type;

export { EnteredMonthSchema as EnteredMonth };

const AmountSchema = Schema.Int.annotate({
  description: "Money in minor units (cents), e.g. 1234 for 12.34; negative for money going out",
});

export type Amount = typeof AmountSchema.Type;

export { AmountSchema as Amount };

export const Id = Schema.String;

const BudgetTypeSchema = Schema.Literals(BUDGET_TYPES);

export type BudgetType = typeof BudgetTypeSchema.Type;

export { BudgetTypeSchema as BudgetType };

const AccountTypeSchema = Schema.Literals(["asset", "liability", "equity", "income", "expense"]);

export type AccountType = typeof AccountTypeSchema.Type;

export { AccountTypeSchema as AccountType };

const NumberFormatSchema = Schema.Literals([
  "comma-dot",
  "dot-comma",
  "space-comma",
  "apostrophe-dot",
  "comma-dot-in",
]);

export type NumberFormat = typeof NumberFormatSchema.Type;

export { NumberFormatSchema as NumberFormat };

const DateFormatSchema = Schema.Literals([
  "MM/dd/yyyy",
  "dd/MM/yyyy",
  "yyyy-MM-dd",
  "MM.dd.yyyy",
  "dd.MM.yyyy",
]);

export type DateFormat = typeof DateFormatSchema.Type;

export { DateFormatSchema as DateFormat };

const BookSettingsSchema = Schema.Struct({
  name: Schema.String,
  currency: Schema.String.annotate({ description: "ISO 4217 code, e.g. USD; display only." }),
  budgetType: BudgetTypeSchema,
  numberFormat: NumberFormatSchema,
  dateFormat: DateFormatSchema,
  firstDayOfWeek: Schema.Int.annotate({ description: "0 is Sunday." }),
  hideFraction: Schema.Boolean,
  categoryDepth: Schema.Int.annotate({
    description: "How many levels categories may nest inside a group; 1 keeps them flat.",
  }),
  autoApplyReceipts: Schema.Boolean.annotate({
    description:
      "Whether a receipt applies itself once it adds up, every line has a category and one transaction pays only it. Off, a receipt is still linked to its one sure transaction, which stays as it is.",
  }),
  bankAutoSync: Schema.Boolean.annotate({
    description: "The running server fetches linked accounts by itself, up to 4 times a day.",
  }),
  defaultDashboardId: Schema.optionalKey(Id),
}).annotate({ description: "A book's preferences, stored in its `settings` table." });

export type BookSettings = typeof BookSettingsSchema.Type;

export { BookSettingsSchema as BookSettings };

const BookSchema = Schema.Struct({
  id: Id,
  file: Schema.String,
  settings: BookSettingsSchema,
});

export type Book = typeof BookSchema.Type;

export { BookSchema as Book };

const BookInfoSchema = Schema.Struct({
  id: Id,
  name: Schema.String,
  file: Schema.String,
  problem: Schema.optionalKey(Schema.String).annotate({
    description:
      "Why the book cannot be opened: damaged, locked by another process, or from a newer reeve. Its name is then its id.",
  }),
  backupProblem: Schema.optionalKey(Schema.String).annotate({
    description:
      "What is wrong with the book's automatic backups: the latest failed, the book is damaged so no older one is deleted, the book holds far less than one of them, or receipt photos are in none of them.",
  }),
});

export type BookInfo = typeof BookInfoSchema.Type;

export { BookInfoSchema as BookInfo };

const BookBackupSchema = Schema.Struct({
  path: Schema.String,
  takenAt: Schema.String.annotate({ description: "When it was taken, in ISO 8601 and UTC." }),
  kind: Schema.Literals(["daily", "before-update"]).annotate({
    description: "Taken once a day, or before a newer reeve changed how the book is stored.",
  }),
  bytes: Schema.Int,
}).annotate({ description: "A copy of a book reeve took by itself, which restore_book reads." });

export type BookBackup = typeof BookBackupSchema.Type;

export { BookBackupSchema as BookBackup };

const BookCheckSchema = Schema.Struct({
  id: Id,
  file: Schema.String,
  ok: Schema.Boolean,
  problems: Schema.Array(Schema.String).annotate({
    description: "What is wrong with the book, one sentence each; empty when ok.",
  }),
  backups: Schema.Array(BookBackupSchema).annotate({
    description:
      "The book's automatic backups, newest first. To bring one back, give its path to restore_book, which makes a new book of it. Never copy or move it over the book's own file.",
  }),
  backupProblem: Schema.NullOr(Schema.String).annotate({
    description:
      "What is wrong with the automatic backups: the latest failed, the book is damaged so no older one is deleted, the book holds far less than one of them, or receipt photos are in none of them. Null when nothing is.",
  }),
});

export type BookCheck = typeof BookCheckSchema.Type;

export { BookCheckSchema as BookCheck };

const AccountSchema = Schema.Struct({
  id: Id,
  name: Schema.String,
  type: Schema.Literals(["asset", "liability"]),
  onBudget: Schema.Boolean,
  closed: Schema.Boolean,
  sortOrder: Schema.Int,
  balance: AmountSchema.annotate({ description: "Sum of every posting. In minor units." }),
  cleared: AmountSchema.annotate({ description: "Sum of the cleared postings. In minor units." }),
  uncleared: AmountSchema.annotate({
    description: "Sum of the postings not cleared. In minor units.",
  }),
  notes: Schema.NullOr(Schema.String),
  empty: Schema.Boolean.annotate({
    description: "Has no transaction, so delete_account takes it. A balance of 0 is not the same.",
  }),
}).annotate({
  description:
    "An asset or liability account: checking, savings, a credit card, a loan, an investment.",
});

export type Account = typeof AccountSchema.Type;

export { AccountSchema as Account };

const CategorySchema = Schema.Struct({
  id: Id,
  name: Schema.String,
  groupId: Id,
  parentId: Schema.NullOr(Id).annotate({
    description: "The category it nests under, in the same group; null at the top of the group.",
  }),
  isIncome: Schema.Boolean,
  hidden: Schema.Boolean,
  sortOrder: Schema.Int,
  notes: Schema.NullOr(Schema.String),
  description: Schema.NullOr(Schema.String).annotate({
    description: "What the category is for, so people and agents file transactions alike.",
  }),
});

export type Category = typeof CategorySchema.Type;

export { CategorySchema as Category };

const CategoryGroupSchema = Schema.Struct({
  id: Id,
  name: Schema.String,
  isIncome: Schema.Boolean,
  hidden: Schema.Boolean,
  sortOrder: Schema.Int,
  notes: Schema.NullOr(Schema.String),
  description: Schema.NullOr(Schema.String).annotate({
    description: "What the group is for, so people and agents file transactions alike.",
  }),
  categories: Schema.Array(CategorySchema).annotate({
    description:
      "In tree order: each category followed by its subcategories, siblings by sortOrder.",
  }),
});

export type CategoryGroup = typeof CategoryGroupSchema.Type;

export { CategoryGroupSchema as CategoryGroup };

const LedgerAccountSchema = Schema.Struct({
  id: Id,
  name: Schema.String,
  type: AccountTypeSchema,
  onBudget: Schema.Boolean,
  closed: Schema.Boolean,
  system: Schema.NullOr(Schema.Literals(["opening", "uncategorized"])),
  groupId: Schema.NullOr(Id),
}).annotate({
  description:
    "Any account of the ledger, categories and equity included, for the double-entry views.",
});

export type LedgerAccount = typeof LedgerAccountSchema.Type;

export { LedgerAccountSchema as LedgerAccount };

const PayeeSchema = Schema.Struct({
  id: Id,
  name: Schema.String,
  description: Schema.NullOr(Schema.String).annotate({
    description: "Who it is, for a name that does not say.",
  }),
  favorite: Schema.Boolean,
  learnCategories: Schema.Boolean,
  transactionCount: Schema.Int.annotate({ description: "How many transactions name it." }),
});

export type Payee = typeof PayeeSchema.Type;

export { PayeeSchema as Payee };

const PayeeActivitySchema = Schema.Struct({
  ...PayeeSchema.fields,
  rangeTransactions: Schema.Int.annotate({
    description: "Transactions on or after the range's start.",
  }),
  rangeSpent: Schema.Int.annotate({
    description: "Net spending on expense categories in the range, in minor units.",
  }),
  lastTransaction: Schema.NullOr(DaySchema),
  categories: Schema.Array(
    Schema.Struct({ id: Id, name: Schema.String, transactions: Schema.Int }),
  ).annotate({ description: "Every category its transactions use, the most used first." }),
  ruleCount: Schema.Int.annotate({
    description: "How many rules name it, in a condition or an action.",
  }),
  scheduled: Schema.Boolean.annotate({ description: "Whether a schedule's rule names it." }),
  duplicateRules: Schema.Boolean.annotate({
    description:
      'Whether two or more plain "payee is it, set category" rules set the same category.',
  }),
  ruleDisagrees: Schema.Boolean.annotate({
    description:
      "Whether most of its latest transactions use another category than its plain rules set.",
  }),
  newInRange: Schema.Boolean.annotate({
    description: "Whether its first transaction is in the range; never over all time.",
  }),
});

export type PayeeActivity = typeof PayeeActivitySchema.Type;

export { PayeeActivitySchema as PayeeActivity };

const PayeeTotals = Schema.Struct({
  payees: Schema.Int.annotate({ description: "Payees with a transaction in the period." }),
  newPayees: Schema.Int.annotate({
    description: "Those whose first transaction is in the period.",
  }),
  transactions: Schema.Int,
  spent: Schema.Int.annotate({
    description: "Net spending on expense categories, in minor units.",
  }),
});

const PayeeOverviewSchema = Schema.Struct({
  payees: Schema.Array(PayeeActivitySchema),
  total: Schema.Int.annotate({ description: "Every payee in the book, in the range or not." }),
  earliest: Schema.NullOr(DaySchema).annotate({
    description: "The book's first transaction that names a payee.",
  }),
  summary: Schema.Struct({ ...PayeeTotals.fields, previous: Schema.NullOr(PayeeTotals) }).annotate({
    description: "The range's totals, and those of as many days before it; null over all time.",
  }),
  months: Schema.Array(Schema.Struct({ month: Schema.String, ...PayeeTotals.fields })).annotate({
    description: "The last twelve months' totals, oldest first, whatever the range.",
  }),
  movers: Schema.Array(
    Schema.Struct({ id: Id, name: Schema.String, spent: Schema.Int, previousSpent: Schema.Int }),
  ).annotate({
    description: "The largest changes in spending since the period before; none over all time.",
  }),
  priceChanges: Schema.Array(
    Schema.Struct({
      id: Id,
      name: Schema.String,
      from: Schema.Int,
      to: Schema.Int,
      date: DaySchema,
    }),
  ).annotate({
    description: "Amounts that settled on a new value, the latest first, whatever the range.",
  }),
  quiet: Schema.Array(
    Schema.Struct({
      id: Id,
      name: Schema.String,
      lastTransaction: DaySchema,
      silentDays: Schema.Int,
      usualGap: Schema.Number,
    }),
  ).annotate({
    description: "Regular payees silent for far longer than usual, the most recently silent first.",
  }),
  attention: Schema.Struct({
    unused: Schema.Int,
    repeatWithoutRule: Schema.Int,
    duplicateRules: Schema.Int,
    ruleDisagrees: Schema.Int,
  }).annotate({ description: "What to look at, counted over the whole book, whatever the range." }),
});

export type PayeeOverview = typeof PayeeOverviewSchema.Type;

export { PayeeOverviewSchema as PayeeOverview };

const PostingSchema = Schema.Struct({
  id: Id,
  accountId: Id,
  amount: AmountSchema,
  memo: Schema.NullOr(Schema.String),
  categoryId: Schema.NullOr(Id).annotate({
    description:
      "On an off-budget account's posting in a transfer from the budget: the category it counts in.",
  }),
  cleared: Schema.Boolean,
  reconciled: Schema.Boolean,
  importedId: Schema.NullOr(Schema.String).annotate({
    description: "The bank's id for this line, when it came from a bank.",
  }),
});

export type Posting = typeof PostingSchema.Type;

export { PostingSchema as Posting };

const TransactionSchema = Schema.Struct({
  id: Id,
  date: DaySchema,
  payeeId: Schema.NullOr(Id),
  payee: Schema.NullOr(Schema.String),
  notes: Schema.NullOr(Schema.String),
  scheduleId: Schema.NullOr(Id),
  importedPayee: Schema.NullOr(Schema.String),
  postings: Schema.Array(PostingSchema),
});

export type Transaction = typeof TransactionSchema.Type;

export { TransactionSchema as Transaction };

const PostingInputSchema = Schema.Struct({
  account: Id.annotate({ description: "Account or category id" }),
  amount: AmountSchema.annotate({ description: "Positive is a debit, negative a credit" }),
  memo: Schema.optionalKey(Schema.NullOr(Schema.String)),
  category: Schema.optionalKey(Schema.NullOr(Id)).annotate({
    description:
      "On an off-budget account's posting in a transfer from a budget account: the category it counts against",
  }),
  cleared: Schema.optionalKey(Schema.Boolean),
}).annotate({ description: "A posting as the full double-entry input gives it." });

export type PostingInput = typeof PostingInputSchema.Type;

export { PostingInputSchema as PostingInput };

const SplitInputSchema = Schema.Struct({
  category: Schema.optionalKey(Schema.NullOr(Id)),
  transferAccount: Schema.optionalKey(Schema.NullOr(Id)),
  amount: AmountSchema.annotate({
    description:
      "Signed as the account sees it: negative when money goes out of the account. In minor units.",
  }),
  memo: Schema.optionalKey(Schema.NullOr(Schema.String)),
}).annotate({
  description:
    "One line of a split, as the register enters it: a category or a transfer to an account.",
});

export type SplitInput = typeof SplitInputSchema.Type;

export { SplitInputSchema as SplitInput };

export const EntryFields = {
  date: EnteredDaySchema,
  account: Id.annotate({ description: "The asset or liability account it happens in" }),
  amount: AmountSchema.annotate({
    description: "Signed as the account sees it: negative for a payment, positive for a deposit",
  }),
  payee: Schema.optionalKey(Schema.NullOr(Schema.String)).annotate({
    description: "Payee name; a new name creates the payee",
  }),
  category: Schema.optionalKey(Schema.NullOr(Id)).annotate({
    description: "Category id; leave out for uncategorized",
  }),
  transferAccount: Schema.optionalKey(Schema.NullOr(Id)).annotate({
    description: "Another asset or liability account, making it a transfer",
  }),
  splits: Schema.optionalKey(Schema.Array(SplitInputSchema)).annotate({
    description: "Split lines; their amounts sum to amount",
  }),
  notes: Schema.optionalKey(Schema.NullOr(Schema.String)),
  cleared: Schema.optionalKey(Schema.Boolean),
};

const CounterpartSchema = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("category"), id: Id, name: Schema.String }),
  Schema.Struct({ kind: Schema.Literal("transfer"), id: Id, name: Schema.String }),
  Schema.Struct({ kind: Schema.Literal("split"), count: Schema.Int }),
  Schema.Struct({ kind: Schema.Literal("uncategorized") }),
  Schema.Struct({ kind: Schema.Literal("other"), id: Id, name: Schema.String }),
]).annotate({
  description: "What a register row shows on the other side of the account's posting.",
});

export type Counterpart = typeof CounterpartSchema.Type;

export { CounterpartSchema as Counterpart };

const SplitLineSchema = Schema.Struct({
  postingId: Id,
  accountId: Id,
  name: Schema.String,
  kind: Schema.Literals(["category", "transfer", "uncategorized", "other"]),
  amount: AmountSchema.annotate({
    description: "As the register's account sees it: the negated posting. In minor units.",
  }),
  memo: Schema.NullOr(Schema.String),
});

export type SplitLine = typeof SplitLineSchema.Type;

export { SplitLineSchema as SplitLine };

const RegisterRowSchema = Schema.Struct({
  transactionId: Id,
  postingId: Id,
  accountId: Id,
  accountName: Schema.String,
  date: DaySchema,
  payeeId: Schema.NullOr(Id),
  payee: Schema.NullOr(Schema.String),
  notes: Schema.NullOr(Schema.String),
  amount: AmountSchema,
  cleared: Schema.Boolean,
  reconciled: Schema.Boolean,
  scheduleId: Schema.NullOr(Id),
  counterpart: CounterpartSchema,
  splits: Schema.Array(SplitLineSchema),
  balance: Schema.NullOr(AmountSchema).annotate({
    description:
      "The account's balance after this row, when the rows come in date order unfiltered.",
  }),
}).annotate({
  description:
    "One row of an account's register: its posting in a transaction, with the other side.",
});

export type RegisterRow = typeof RegisterRowSchema.Type;

export { RegisterRowSchema as RegisterRow };

const RegisterPageSchema = Schema.Struct({
  rows: Schema.Array(RegisterRowSchema),
  total: Schema.Int,
});

export type RegisterPage = typeof RegisterPageSchema.Type;

export { RegisterPageSchema as RegisterPage };

const FigureRecordsSchema = Schema.Struct({
  total: AmountSchema.annotate({
    description: "The figure: the sum of the rows' counted amounts. In minor units.",
  }),
  rows: Schema.Array(
    Schema.Struct({
      counted: AmountSchema.annotate({
        description:
          "What this row adds to the figure: the row's own amount, or its lines in the category for a split. In minor units.",
      }),
      row: RegisterRowSchema,
    }),
  ),
}).annotate({
  description:
    "The register rows behind one figure, such as a budget cell or a report's, with what each counts toward it.",
});

export type FigureRecords = typeof FigureRecordsSchema.Type;

export { FigureRecordsSchema as FigureRecords };

const BudgetCategoryMonthSchema = Schema.Struct({
  id: Id,
  budgeted: AmountSchema,
  spent: AmountSchema.annotate({
    description:
      "Activity in the month: negative for spending, positive for income. In minor units.",
  }),
  balance: AmountSchema.annotate({
    description:
      "Envelope: what is left, carried into next month. Tracking: budgeted plus spent. In minor units.",
  }),
  carryover: Schema.Boolean,
  goal: Schema.NullOr(AmountSchema),
  longGoal: Schema.NullOr(AmountSchema),
  total: Schema.Struct({
    budgeted: AmountSchema,
    spent: AmountSchema,
    balance: AmountSchema,
  }).annotate({
    description:
      "The category's figures plus all its subcategories'; equal to its own for a leaf. Display only.",
  }),
});

export type BudgetCategoryMonth = typeof BudgetCategoryMonthSchema.Type;

export { BudgetCategoryMonthSchema as BudgetCategoryMonth };

const BudgetGroupMonthSchema = Schema.Struct({
  id: Id,
  budgeted: AmountSchema,
  spent: AmountSchema,
  balance: AmountSchema,
});

export type BudgetGroupMonth = typeof BudgetGroupMonthSchema.Type;

export { BudgetGroupMonthSchema as BudgetGroupMonth };

const EnvelopeSummarySchema = Schema.Struct({
  type: Schema.Literal("envelope"),
  income: AmountSchema,
  fromLastMonth: AmountSchema,
  lastMonthOverspent: AmountSchema.annotate({
    description:
      "Overspending of last month in categories without rollover, taken from this month. In minor units.",
  }),
  totalBudgeted: AmountSchema.annotate({
    description: "Negative: what this month assigns. In minor units.",
  }),
  hold: AmountSchema.annotate({ description: "Held for next month. In minor units." }),
  toBudget: AmountSchema,
  totalSpent: AmountSchema,
  totalBalance: AmountSchema,
});

export type EnvelopeSummary = typeof EnvelopeSummarySchema.Type;

export { EnvelopeSummarySchema as EnvelopeSummary };

const TrackingSummarySchema = Schema.Struct({
  type: Schema.Literal("tracking"),
  budgetedIncome: AmountSchema,
  income: AmountSchema,
  budgetedExpenses: AmountSchema,
  spent: AmountSchema,
  budgetedSaved: AmountSchema.annotate({
    description: "Budgeted income minus budgeted expenses. In minor units.",
  }),
  saved: AmountSchema.annotate({ description: "Income minus spending. In minor units." }),
});

export type TrackingSummary = typeof TrackingSummarySchema.Type;

export { TrackingSummarySchema as TrackingSummary };

const BudgetMonthSchema = Schema.Struct({
  month: MonthSchema,
  categories: Schema.Array(BudgetCategoryMonthSchema),
  groups: Schema.Array(BudgetGroupMonthSchema),
  summary: Schema.Union([EnvelopeSummarySchema, TrackingSummarySchema]),
  note: Schema.NullOr(Schema.String),
});

export type BudgetMonth = typeof BudgetMonthSchema.Type;

export { BudgetMonthSchema as BudgetMonth };

const BudgetViewSchema = Schema.Struct({
  budgetType: BudgetTypeSchema,
  range: Schema.Struct({ start: MonthSchema, end: MonthSchema }).annotate({
    description: "The months that can be budgeted, first to last.",
  }),
  groups: Schema.Array(CategoryGroupSchema),
  months: Schema.Array(BudgetMonthSchema),
  uncategorized: Schema.Struct({ count: Schema.Int, amount: AmountSchema }).annotate({
    description: "Uncategorized transactions on budget accounts, which the budget cannot count.",
  }),
});

export type BudgetView = typeof BudgetViewSchema.Type;

export { BudgetViewSchema as BudgetView };

const BookChangeSchema = Schema.Struct({ book: Id }).annotate({
  description: "Sent on the change feed after every write to a book.",
});

export type BookChange = typeof BookChangeSchema.Type;

export { BookChangeSchema as BookChange };

const ServerInfoSchema = Schema.Struct({
  url: Schema.String,
  pid: Schema.Int,
  version: Schema.String,
}).annotate({
  description:
    "`<home>/server.json`, which a running server writes so the CLI and stdio MCP find it (docs/rules/boundaries.md). A hint: a client probes `url` before it trusts it.",
});

export type ServerInfo = typeof ServerInfoSchema.Type;

export { ServerInfoSchema as ServerInfo };

export { BankError } from "./errors/bank-error.ts";

export { BookNotFound } from "./errors/book-not-found.ts";

export { InvalidRequest } from "./errors/invalid-request.ts";

export { NotFound } from "./errors/not-found.ts";

export { RouteNotFound } from "./errors/route-not-found.ts";

export { ServerMismatch } from "./errors/server-mismatch.ts";

export { ServerUnavailable } from "./errors/server-unavailable.ts";

export { StorageError } from "./errors/storage-error.ts";

const DomainErrorSchema = Schema.Union([
  BookNotFound,
  NotFound,
  InvalidRequest,
  StorageError,
  BankError,
  ServerMismatch,
  ServerUnavailable,
  RouteNotFound,
]).annotate({ description: "Every tagged error an operation or a route can fail with." });

export type DomainError = typeof DomainErrorSchema.Type;

export const isDomainError = Schema.is(DomainErrorSchema);

interface TaggedErrorClass extends Schema.Top {
  readonly fields: Schema.Struct.Fields;
  new (fields: Schema.JsonObject): { readonly message: string };
}

export type WireError<E extends Schema.Top> = Schema.Codec<
  E["Type"],
  E["Encoded"] & { readonly message: string }
>;

const wireErrors = new WeakMap<Schema.Top, Schema.Top>();

const isTaggedErrorClass = (schema: Schema.Top): schema is TaggedErrorClass =>
  "fields" in schema && Predicate.isFunction(schema);

const isUnionOfSchemas = (
  schema: Schema.Top,
): schema is Schema.Top & { readonly members: readonly Schema.Top[] } =>
  "members" in schema &&
  Array.isArray(schema.members) &&
  schema.members.every((member) => Schema.isSchema(member));

const httpApiStatusOf = (schema: Schema.Top) => {
  const status = SchemaAST.resolve(schema.ast)?.httpApiStatus;
  return Predicate.isNumber(status) ? { httpApiStatus: status } : {};
};

const wireCodecOf = (error: Schema.Top): Schema.Top => {
  if (!isTaggedErrorClass(error)) {
    throw new TypeError("wireError takes a Schema.TaggedError class");
  }
  const { fields } = error;
  const encoded = Object.fromEntries(
    Object.entries(fields).map(([key, field]) => [key, Schema.toEncoded(field)]),
  );
  const ownMessage = "message" in fields;
  const withMessage = SchemaTransformation.transform<Schema.JsonObject, Schema.JsonObject>({
    decode: (wire) => {
      if (ownMessage) {
        return wire;
      }
      const { message: _derived, ...values } = wire;
      return values;
    },
    encode: (values) => {
      const { _tag: _omitted, ...fieldValues } = values;
      return Object.fromEntries([
        ...Object.entries(values),
        ["message", new error(fieldValues).message],
      ]);
    },
  });

  return Schema.Struct({ ...encoded, message: Schema.String })
    .pipe(
      Schema.decodeTo(
        Schema.toCodecJson(error),
        // SAFETY: the transform maps the error's encoded fields plus `message` to the fields the class decodes, which the class schema checks on both sides.
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- decodeTo types its transformation by both codecs, which a transform built from the class's runtime fields cannot name.
        withMessage as never,
      ),
    )
    .annotate(httpApiStatusOf(error));
};

export const wireError = <E extends Schema.Top>(error: E): WireError<E> => {
  const codec = wireErrors.get(error) ?? wireCodecOf(error);
  wireErrors.set(error, codec);

  // SAFETY: wireCodecOf decodes to the error's own JSON codec and encodes its fields plus `message`, which is WireError<E>.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the codec is built from the class's runtime fields, so its static type cannot follow E.
  return codec as WireError<E>;
};

export const wireErrorsOf = (error: Schema.Top): Schema.Codec<unknown, unknown>[] =>
  isUnionOfSchemas(error) ? error.members.flatMap(wireErrorsOf) : [wireError(error)];
