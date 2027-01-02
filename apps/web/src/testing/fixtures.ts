import type {
  BankLink,
  DashboardPage,
  DiscoveredSchedule,
  ProductOverview,
  ReceiptOverview,
  RuleActivity,
  RuleOverview,
  ScheduleActivity,
  ScheduleOverview,
  Tag,
  Widget,
} from "@reeve/contract/catalog";
import type {
  Account,
  Book,
  BudgetCategoryMonth,
  BudgetMonth,
  BudgetView,
  Category,
  CategoryGroup,
  EnvelopeSummary,
  Payee,
  PayeeActivity,
  PayeeOverview,
  Posting,
  RegisterRow,
  Transaction,
} from "@reeve/contract";

export const book: Book = {
  id: "b1",
  file: "/tmp/b1.sqlite",
  settings: {
    name: "My Budget",
    currency: "USD",
    budgetType: "envelope",
    numberFormat: "comma-dot",
    dateFormat: "MM/dd/yyyy",
    firstDayOfWeek: 0,
    hideFraction: false,
    categoryDepth: 2,
    autoApplyReceipts: false,
    bankAutoSync: false,
  },
};

export const idOf = (name: string) => `id-of-${name}`;

export const payee = (name: string, fields: Partial<Payee> = {}): Payee => ({
  id: idOf(name),
  name,
  description: null,
  favorite: false,
  learnCategories: true,
  transactionCount: 0,
  ...fields,
});

export const payeeActivity = (
  name: string,
  fields: Partial<PayeeActivity> = {},
): PayeeActivity => ({
  ...payee(name),
  rangeTransactions: 0,
  rangeSpent: 0,
  lastTransaction: null,
  categories: [],
  ruleCount: 0,
  scheduled: false,
  duplicateRules: false,
  ruleDisagrees: false,
  newInRange: false,
  ...fields,
});

export const ruleActivity = (id: string, fields: Partial<RuleActivity> = {}): RuleActivity => ({
  id,
  everyAccount: true,
  stage: "default",
  conditionsOp: "and",
  conditions: [{ field: "payee", op: "is", value: "grocer" }],
  actions: [{ op: "set", field: "category", value: "food" }],
  position: 1,
  schedule: null,
  matches: 0,
  totalMatches: 0,
  lastMatch: null,
  months: [],
  categorized: 0,
  carryingCategory: 0,
  problems: { conflict: false, duplicate: false, quiet: false, disagrees: false, stale: [] },
  ...fields,
});

export const scheduleActivity = (
  name: string,
  fields: Partial<ScheduleActivity> = {},
): ScheduleActivity => ({
  id: idOf(name),
  name,
  ruleId: "r",
  nextDate: "2026-11-10",
  completed: false,
  postsTransaction: false,
  payeeId: "p",
  payee: "Landlord",
  accountId: "a",
  account: "Checking",
  amount: { op: "is", value: -1000 },
  date: "2026-11-10",
  dateOp: "isapprox",
  categoryId: "c",
  notes: null,
  description: "",
  status: "scheduled",
  expected: -1000,
  monthly: -1000,
  categoryName: "Bills",
  occurrences: ["2026-11-10"],
  charges: [],
  linkedTransactions: 0,
  drift: null,
  quiet: null,
  endsOn: null,
  ...fields,
});

export const discovered = (
  payeeId: string | null,
  fields: Partial<DiscoveredSchedule> = {},
): DiscoveredSchedule => ({
  accountId: "a",
  account: "Checking",
  payeeId,
  payee: payeeId,
  amount: -500,
  amountOp: "is",
  date: { start: "2026-10-10", frequency: "monthly", interval: 1 },
  dateOp: "isapprox",
  description: "Every month on the 10th",
  ...fields,
});

export const pane = {
  request: null,
  opened: 1,
  open: true,
  unsaved: false,
  saving: false,
  saveAsked: false,
  asking: false,
  error: null,
};

export const account = (id: string, fields: Partial<Account> = {}): Account => ({
  id,
  name: id,
  type: "asset",
  onBudget: true,
  closed: false,
  sortOrder: 0,
  balance: 0,
  cleared: 0,
  uncleared: 0,
  notes: null,
  empty: false,
  ...fields,
});

export const registerRow = (id: string, fields: Partial<RegisterRow> = {}): RegisterRow => ({
  transactionId: id,
  postingId: `${id}:posting`,
  accountId: "checking",
  accountName: "Checking",
  date: "2026-11-02",
  payeeId: null,
  payee: null,
  notes: null,
  amount: -1000,
  cleared: false,
  reconciled: false,
  scheduleId: null,
  counterpart: { kind: "uncategorized" },
  splits: [],
  balance: null,
  ...fields,
});

export const transaction = (id: string, fields: Partial<Transaction> = {}): Transaction => ({
  id,
  date: "2026-11-02",
  payeeId: null,
  payee: null,
  notes: null,
  scheduleId: null,
  importedPayee: null,
  postings: [],
  ...fields,
});

export const posting = (accountId: string, fields: Partial<Posting> = {}): Posting => ({
  id: `${accountId}:posting`,
  accountId,
  amount: -1000,
  memo: null,
  categoryId: null,
  cleared: false,
  reconciled: false,
  importedId: null,
  ...fields,
});

export const bankLink = (accountId: string, fields: Partial<BankLink> = {}): BankLink => ({
  account: accountId,
  accountName: "Giro",
  connection: "c1",
  bank: "Erste Bank",
  providerAccount: "p1",
  historyStart: "2026-10-01",
  status: "ok",
  statusMessage: null,
  lastSyncedAt: null,
  retryAfter: null,
  fetchesToday: 0,
  bankBalance: null,
  bankBalanceType: null,
  bankBalanceBooked: true,
  cleared: 0,
  ...fields,
});

export const category = (
  id: string,
  groupId: string,
  parentId: string | null = null,
  name = id,
): Category => ({
  id,
  name,
  groupId,
  parentId,
  isIncome: groupId === "income",
  hidden: false,
  sortOrder: 0,
  notes: null,
  description: null,
});

export const categoryGroup = (id: string, categories: readonly Category[]): CategoryGroup => ({
  id,
  name: id,
  isIncome: id === "income",
  hidden: false,
  sortOrder: 0,
  notes: null,
  description: null,
  categories,
});

export const budgetCell = (
  id: string,
  fields: Partial<BudgetCategoryMonth> = {},
): BudgetCategoryMonth => ({
  id,
  budgeted: 0,
  spent: 0,
  balance: 0,
  carryover: false,
  goal: null,
  longGoal: null,
  total: { budgeted: 0, spent: 0, balance: 0 },
  ...fields,
});

export const envelope = (fields: Partial<EnvelopeSummary> = {}): EnvelopeSummary => ({
  type: "envelope",
  income: 0,
  fromLastMonth: 0,
  lastMonthOverspent: 0,
  totalBudgeted: 0,
  hold: 0,
  toBudget: 0,
  totalSpent: 0,
  totalBalance: 0,
  ...fields,
});

export const budgetMonth = (month: string, fields: Partial<BudgetMonth> = {}): BudgetMonth => ({
  month,
  categories: [],
  groups: [],
  summary: envelope(),
  note: null,
  ...fields,
});

export const budgetView = (
  groups: readonly CategoryGroup[],
  months: readonly BudgetMonth[],
): BudgetView => ({
  budgetType: "envelope",
  range: { start: "2026-01", end: "2027-12" },
  groups,
  months,
  uncategorized: { count: 0, amount: 0 },
});

export const widget = (type: string, fields: Partial<Widget> = {}): Widget => ({
  id: "w",
  pageId: "p",
  type,
  x: 0,
  y: 0,
  width: 4,
  height: 2,
  definition: null,
  config: null,
  availability: "available",
  ...fields,
});

export const dashboard = (id: string, fields: Partial<DashboardPage> = {}): DashboardPage => ({
  id,
  name: id,
  sortOrder: 0,
  isDefault: false,
  widgets: [],
  ...fields,
});

export const ruleOverview = (rules: readonly RuleActivity[]): RuleOverview => ({
  rules,
  unreadable: [],
  summary: { active: 0, transactions: 0, covered: 0, uncategorized: 0, previous: null },
  months: [],
  suggestions: [],
  suggestionCount: 0,
  uncategorizedPayees: 0,
});

export const payeeOverview = (payees: readonly PayeeActivity[]): PayeeOverview => ({
  payees,
  total: payees.length,
  earliest: null,
  summary: { payees: 0, newPayees: 0, transactions: 0, spent: 0, previous: null },
  months: [],
  movers: [],
  priceChanges: [],
  quiet: [],
  attention: { unused: 0, repeatWithoutRule: 0, duplicateRules: 0, ruleDisagrees: 0 },
});

export const scheduleOverview = (schedules: readonly ScheduleActivity[]): ScheduleOverview => ({
  today: "2026-11-01",
  until: "2027-01-30",
  schedules,
  noAccount: 0,
  months: [],
});

const receiptPeriod = { receipts: 0, spent: 0, refunds: 0, purchases: 0, average: 0 };

export const receiptOverview = (): ReceiptOverview => ({
  total: 0,
  earliest: null,
  firstTransaction: null,
  summary: { ...receiptPeriod, previous: null },
  months: [],
  pipeline: { balance: 0, match: 0, categorize: 0, apply: 0, finished: 0 },
  unfinished: 0,
  stores: [],
  storeChoices: [],
  categories: [],
  unitemized: 0,
  coverage: { recorded: 0, covered: 0, unlinked: 0 },
  attention: {
    off: 0,
    offAmount: 0,
    noLines: 0,
    noPayment: 0,
    paymentFound: 0,
    uncategorizedLines: 0,
    uncategorizedLineCount: 0,
    unapplied: 0,
    possibleDuplicates: 0,
    lineMismatch: 0,
    old: 0,
    oldDays: 30,
  },
});

export const productOverview = (): ProductOverview => ({
  products: [],
  earliest: null,
  summary: {
    products: 0,
    spent: 0,
    purchases: 0,
    unassignedSpent: 0,
    archivedSpent: 0,
    archivedProducts: 0,
    previous: null,
  },
  months: [],
  movers: { dearer: [], cheaper: [], dearerCount: 0, cheaperCount: 0 },
  categories: [],
  attention: { unassigned: 0, named: 0, uncategorized: 0, duplicates: 0, unmeasured: 0 },
});

export const tag = (name: string, fields: Partial<Tag> = {}): Tag => ({
  id: idOf(name),
  tag: name,
  color: null,
  description: null,
  hidden: false,
  count: 0,
  ...fields,
});
