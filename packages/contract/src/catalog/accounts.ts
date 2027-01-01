import { Schema } from "effect";
import { Account, Amount, Day, EnteredDay, Id, LedgerAccount, Month } from "../domain.ts";
import { AccountScopeFields, BookField, IdField, cli, inBook } from "../operation.ts";
import type { Operation } from "../operation.ts";

const AccountId = IdField("Account id");

const ActivityTotals = {
  in: Schema.Int,
  out: Schema.Int,
  transfers: Schema.Int,
  opening: Schema.Int,
  count: Schema.Int,
};

const ActivityRank = Schema.Struct({
  id: Id,
  name: Schema.String,
  amount: Schema.Int.annotate({ description: "Net spending, refunds taken off." }),
  previous: Schema.Int,
  count: Schema.Int.annotate({ description: "Register rows in the period." }),
}).annotate({
  description: "A ranked category, payee or account, with the same number for the period before.",
});

const AccountActivitySchema = Schema.Struct({
  uncategorizedId: Schema.NullOr(Id).annotate({
    description:
      'The system category "Uncategorized", which ranks among the others; null until first used.',
  }),
  earliest: Schema.NullOr(Month).annotate({
    description: "The first month with a transaction in scope.",
  }),
  months: Schema.Array(
    Schema.Struct({ month: Month, balance: Schema.NullOr(Schema.Int), ...ActivityTotals }),
  ).annotate({
    description:
      "The chart's months, oldest first. No gaps up to a year ahead; later months appear only if they have rows. `balance` is null for the uncategorized queue.",
  }),
  period: Schema.Struct({
    from: Schema.NullOr(Month),
    to: Schema.NullOr(Month),
    ...ActivityTotals,
    previous: Schema.NullOr(Schema.Struct(ActivityTotals)).annotate({
      description:
        "As many months just before it; null when the scope does not reach that far back.",
    }),
  }).annotate({
    description: "The months the totals and rankings cover: the chosen month, or the range.",
  }),
  categories: Schema.Array(ActivityRank).annotate({
    description:
      "Where the money went: the largest net spenders of the period. Transfers are not spending.",
  }),
  payees: Schema.Array(ActivityRank),
  accounts: Schema.Array(ActivityRank).annotate({
    description: "For the uncategorized queue: what waits in each account. Empty otherwise.",
  }),
  projection: Schema.Array(
    Schema.Struct({ month: Month, balance: Schema.Int, scheduled: Schema.Int }),
  ).annotate({
    description:
      "Month-end balances from this month on with the schedules' coming transactions added.",
  }),
  attention: Schema.Struct({
    uncategorized: Schema.Int.annotate({
      description:
        "Rows on budget accounts with no category, as the uncategorized view lists them.",
    }),
    oldUncleared: Schema.Int.annotate({
      description: "Rows neither cleared nor reconciled, dated more than 30 days ago.",
    }),
    toReconcile: Schema.Int.annotate({ description: "Rows cleared but not yet reconciled." }),
    lastReconciled: Schema.NullOr(Day).annotate({
      description:
        "The latest day with a reconciled row, which is not when the reconciling happened.",
    }),
    missedSchedules: Schema.Int.annotate({
      description: "Schedules whose date has passed with nothing recorded.",
    }),
  }),
});

export type AccountActivity = typeof AccountActivitySchema.Type;

export { AccountActivitySchema as AccountActivity };

export const accounts = {
  list_accounts: {
    description:
      "List the asset and liability accounts (checking, savings, credit cards, loans) in their order, with balances. Closed accounts only when closed is true.",
    readonly: true,
    input: Schema.Struct({
      book: BookField,
      closed: Schema.optionalKey(Schema.Boolean).annotate({
        description: "Include closed accounts",
      }),
    }),
    success: Schema.Array(Account),
    error: inBook(),
    http: { method: "GET", path: "/books/:book/accounts" },
    cli: { command: ["accounts", "list"], description: "List accounts and balances" },
  },
  account_activity: {
    description:
      "How an account or a set of accounts got to its balance: month-end balances, money in and out by month (category lines only, so transfers are not spending), the top categories and payees of a period against the period before, the schedules' projected balances, and what needs tidying (uncategorized, old uncleared, last reconciled day, missed schedules). All accounts when no scope is given.",
    readonly: true,
    input: Schema.Struct({
      book: BookField,
      ...AccountScopeFields,
      uncategorized: Schema.optionalKey(Schema.Boolean).annotate({
        description: "Only the transactions of budget accounts that have no category",
      }),
      months: Schema.optionalKey(Schema.Int).annotate({
        description: "How many months up to this one to cover; all of them by default",
      }),
      month: Schema.optionalKey(Month).annotate({
        description: "Narrow the totals and rankings to this month; the months stay as they are",
      }),
    }),
    success: AccountActivitySchema,
    error: inBook(),
    http: { method: "GET", path: "/books/:book/accounts/activity" },
    cli: {
      command: ["accounts", "activity"],
      description: "Show how an account got to its balance",
    },
  },
  list_ledger_accounts: {
    description:
      "List every account of the double-entry ledger: assets, liabilities, equity, and the income and expense accounts that are the budget's categories.",
    readonly: true,
    input: Schema.Struct({ book: BookField }),
    success: Schema.Array(LedgerAccount),
    error: inBook(),
    http: { method: "GET", path: "/books/:book/ledger-accounts" },
  },
  create_account: {
    description:
      "Create an account. A starting balance becomes an opening-balance transaction on its date; on a budget account it goes to To Budget.",
    readonly: false,
    input: Schema.Struct({
      book: BookField,
      name: Schema.NonEmptyString.annotate(cli({ positional: true })),
      type: Schema.optionalKey(Schema.Literals(["asset", "liability"])).annotate({
        description: "asset (default) or liability, as a credit card or loan",
      }),
      onBudget: Schema.optionalKey(Schema.Boolean).annotate({
        description: "Whether the budget covers it; true by default",
      }),
      balance: Schema.optionalKey(Amount).annotate({ description: "Starting balance in cents" }),
      date: Schema.optionalKey(EnteredDay).annotate({
        description: "Day of the starting balance; today by default",
      }),
    }),
    success: Account,
    error: inBook(),
    http: { method: "POST", path: "/books/:book/accounts" },
    cli: {
      command: ["accounts", "create"],
      description: "Create an account",
      examples: [
        {
          command: 'reeve accounts create "Checking" --balance 150000',
          description: "1,500.00 to start",
        },
        { command: 'reeve accounts create "Visa" --type liability', description: "A credit card" },
      ],
    },
  },
  update_account: {
    description: "Rename an account or move it on or off budget.",
    readonly: false,
    idempotent: true,
    input: Schema.Struct({
      book: BookField,
      id: AccountId,
      name: Schema.optionalKey(Schema.NonEmptyString),
      onBudget: Schema.optionalKey(Schema.Boolean),
    }),
    success: Account,
    error: inBook(),
    http: { method: "PATCH", path: "/books/:book/accounts/:id" },
    cli: {
      command: ["accounts", "update"],
      description: "Rename an account or change its budget status",
    },
  },
  move_account: {
    description: "Place an account before another one in the list, or last when before is null.",
    readonly: false,
    idempotent: true,
    input: Schema.Struct({
      book: BookField,
      id: AccountId,
      before: Schema.NullOr(Schema.String),
    }),
    success: Schema.Array(Account),
    error: inBook(),
    http: { method: "POST", path: "/books/:book/accounts/:id/move" },
  },
  close_account: {
    description:
      "Close an account. A remaining balance is moved first: to transferAccount as a transfer, or, for an on-budget account closing into the budget, to category. It keeps its transactions, note, rules, schedules and bank link, and reopen_account opens it again.",
    readonly: false,
    input: Schema.Struct({
      book: BookField,
      id: AccountId,
      transferAccount: Schema.optionalKey(Schema.String),
      category: Schema.optionalKey(Schema.String),
    }),
    success: Schema.Struct({ id: Schema.String }),
    error: inBook(),
    http: { method: "POST", path: "/books/:book/accounts/:id/close" },
    cli: { command: ["accounts", "close"], description: "Close an account" },
  },
  reopen_account: {
    description: "Reopen a closed account.",
    readonly: false,
    idempotent: true,
    input: Schema.Struct({ book: BookField, id: AccountId }),
    success: Account,
    error: inBook(),
    http: { method: "POST", path: "/books/:book/accounts/:id/reopen" },
    cli: { command: ["accounts", "reopen"], description: "Reopen a closed account" },
  },
  delete_account: {
    description:
      "Delete an account that has no transaction, open or closed, with its note, its bank link and its memory of bank lines; undo brings them back, but a bank link may need linking again when the bank's consent changed since. An account with a transaction is refused (close_account keeps it), and so is one that a rule, schedule, saved report or dashboard widget names.",
    readonly: false,
    destructive: true,
    input: Schema.Struct({ book: BookField, id: AccountId }),
    success: Schema.Struct({ deleted: Schema.String }),
    error: inBook(),
    http: { method: "DELETE", path: "/books/:book/accounts/:id" },
    cli: { command: ["accounts", "delete"], description: "Delete an account with no transactions" },
  },
  reconcile_account: {
    description:
      "Reconcile an account with a bank statement: when its cleared balance differs from balance, a cleared adjustment transaction makes up the difference (when adjust is true); then every cleared posting is locked as reconciled.",
    readonly: false,
    input: Schema.Struct({
      book: BookField,
      id: AccountId,
      balance: Amount.annotate({ description: "The statement's balance in cents" }),
      adjust: Schema.optionalKey(Schema.Boolean).annotate({
        description:
          "Add an adjustment transaction for a difference; without it a difference is refused",
      }),
      date: Schema.optionalKey(EnteredDay),
    }),
    success: Schema.Struct({
      reconciled: Schema.Int,
      adjustment: Schema.NullOr(Amount),
    }),
    error: inBook(),
    http: { method: "POST", path: "/books/:book/accounts/:id/reconcile" },
    cli: { command: ["accounts", "reconcile"], description: "Reconcile with a statement balance" },
  },
} satisfies Record<string, Operation>;
