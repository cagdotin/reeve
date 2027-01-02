import { Schema } from "effect";
import { Amount, Day, Id, Transaction } from "../domain.ts";
import { BookField, IdField, cli, inBook } from "../operation.ts";
import type { Operation } from "../operation.ts";
import { LINKED_BY, PAID_OUTSIDE, RECEIPT_STAGES } from "../receipts.ts";
import {
  Ids,
  Paging,
  Range,
  ReceiptUnit,
  nullable,
  optional,
  optionalList,
} from "./purchase-fields.ts";

const AdjustmentKindSchema = Schema.Literals([
  "tax",
  "discount",
  "coupon",
  "tip",
  "deposit",
  "fee",
  "rounding",
  "other",
]);

export type AdjustmentKind = typeof AdjustmentKindSchema.Type;

export { AdjustmentKindSchema as AdjustmentKind };

const Time = Schema.String.pipe(
  Schema.check(
    Schema.isPattern(/^(?:[01]\d|2[0-3]):[0-5]\d$/u, { message: "Use a time such as 14:05" }),
  ),
);

const PaidOutsideSchema = Schema.Literals(PAID_OUTSIDE);

export { PaidOutsideSchema as PaidOutside };

const ReceiptLineSchema = Schema.Struct({
  id: Id,
  receiptId: Id,
  position: Schema.Int,
  text: Schema.String.annotate({ description: "As printed." }),
  code: Schema.NullOr(Schema.String),
  quantity: Schema.Number,
  unit: Schema.NullOr(ReceiptUnit),
  unitPrice: Schema.NullOr(Schema.Number).annotate({
    description: "Minor units per unit, fractions allowed.",
  }),
  lineTotal: Amount,
  computedTotal: Schema.NullOr(Amount).annotate({
    description: "quantity × unitPrice rounded half away from zero; null without a unit price.",
  }),
  packSize: Schema.NullOr(Schema.Number),
  productId: Schema.NullOr(Id),
  product: Schema.NullOr(Schema.String),
  itemCategoryId: Schema.NullOr(Id),
  budgetCategoryId: Schema.NullOr(Id),
  notes: Schema.NullOr(Schema.String),
  effectiveItemCategoryId: Schema.NullOr(Id).annotate({
    description: "The line's item category, else its product's (or a parent product's).",
  }),
  effectiveBudgetCategoryId: Schema.NullOr(Id).annotate({
    description:
      "The line's budget category, else the nearest item category's up the tree; null: unresolved.",
  }),
  effectiveBudgetCategory: Schema.NullOr(Schema.String),
});

export type ReceiptLine = typeof ReceiptLineSchema.Type;

export { ReceiptLineSchema as ReceiptLine };

const ReceiptAdjustmentSchema = Schema.Struct({
  id: Id,
  position: Schema.Int,
  kind: AdjustmentKindSchema,
  amount: Amount,
  description: Schema.NullOr(Schema.String),
});

export type ReceiptAdjustment = typeof ReceiptAdjustmentSchema.Type;

export { ReceiptAdjustmentSchema as ReceiptAdjustment };

const ReceiptPaymentSchema = Schema.Struct({
  transactionId: Id,
  amount: Amount.annotate({
    description: "How much of the receipt this transaction pays. In minor units.",
  }),
  date: Day,
  accountId: Schema.NullOr(Id).annotate({
    description:
      "The account it is paid from; null if the transaction became a transfer between two.",
  }),
  account: Schema.NullOr(Schema.String),
  payee: Schema.NullOr(Schema.String),
  transactionAmount: Amount.annotate({
    description: "The transaction's register amount: negative for a payment. In minor units.",
  }),
  applied: Schema.Boolean.annotate({
    description: "The transaction's postings carry this receipt's split.",
  }),
  linkedBy: Schema.NullOr(Schema.Literals(LINKED_BY)).annotate({
    description:
      "Who linked it: person (or an agent asked to), or reeve, which picked a sure match itself, auto_match_receipts included. null when it was linked before reeve kept this. Check one by reeve: link_receipt_payment with the same transaction and amount confirms it, unlink_receipt_payment takes it away.",
  }),
});

export type ReceiptPayment = typeof ReceiptPaymentSchema.Type;

export { ReceiptPaymentSchema as ReceiptPayment };

const ReceiptPhotoSchema = Schema.Struct({
  id: Id,
  receiptId: Id,
  position: Schema.Int,
  fileName: Schema.String,
  mimeType: Schema.String,
  size: Schema.Int,
  sha256: Schema.String,
  path: Schema.String.annotate({ description: "The file on this computer." }),
  exists: Schema.Boolean.annotate({
    description: "False when the file is gone from the receipts folder.",
  }),
});

export type ReceiptPhoto = typeof ReceiptPhotoSchema.Type;

export { ReceiptPhotoSchema as ReceiptPhoto };

const ReceiptStatusSchema = Schema.Struct({
  itemsTotal: Amount,
  adjustmentsTotal: Amount,
  expectedTotal: Amount,
  difference: Amount.annotate({ description: "total − expectedTotal. In minor units." }),
  balanced: Schema.Boolean.annotate({ description: "|difference| ≤ 1 cent." }),
  paidAmount: Amount,
  matched: Schema.Boolean.annotate({
    description: "Linked payments add up to the total, or it was paid outside the book.",
  }),
  categorized: Schema.Boolean.annotate({
    description: "Every line resolves to a budget category (and there is a line).",
  }),
  applied: Schema.Boolean.annotate({
    description:
      "Every linked transaction carries the receipt's split. True when it was paid outside the book: nothing is left to split.",
  }),
  lineCount: Schema.Int,
  unassignedLines: Schema.Int,
  uncategorizedLines: Schema.Int,
}).annotate({ description: "Computed on every read, never stored." });

export type ReceiptStatus = typeof ReceiptStatusSchema.Type;

export { ReceiptStatusSchema as ReceiptStatus };

export const RECEIPT_CHECKS = [
  "off",
  "no_lines",
  "no_payment",
  "payment_found",
  "uncategorized_lines",
  "unapplied",
  "possible_duplicate",
  "line_mismatch",
  "old",
] as const;

export type ReceiptCheck = (typeof RECEIPT_CHECKS)[number];

export const RECEIPT_SORTS = ["date", "store", "lines", "total", "progress"] as const;

export type ReceiptSort = (typeof RECEIPT_SORTS)[number];

const ReceiptWarningSchema = Schema.Struct({
  code: Schema.Literals([
    "line_total_mismatch",
    "unbalanced",
    "unpaid",
    "overpaid",
    "overclaimed",
    "possible_duplicate",
  ]),
  message: Schema.String,
  lineId: Schema.NullOr(Id),
});

export type ReceiptWarning = typeof ReceiptWarningSchema.Type;

export { ReceiptWarningSchema as ReceiptWarning };

const ReceiptHeader = {
  id: Id,
  payeeId: Schema.NullOr(Id),
  payee: Schema.NullOr(Schema.String),
  printedStore: Schema.NullOr(Schema.String).annotate({
    description:
      "The store's name as the receipt prints it, which can differ from the payee; null without a store, or when only a payee id was given.",
  }),
  date: Day,
  time: Schema.NullOr(Schema.String),
  total: Amount,
  paidOutside: Schema.NullOr(PaidOutsideSchema).annotate({
    description:
      "How it was paid when no transaction in this book pays it: cash, or elsewhere (another card or book). null otherwise.",
  }),
  notes: Schema.NullOr(Schema.String),
  externalId: Schema.NullOr(Schema.String),
  createdAt: Schema.Int,
  duplicates: Schema.Array(Id).annotate({
    description:
      "Other receipts that may be this one added twice: the same day and total, and the same or a similar store (or one without a store). Two receipts that are both paid in full, or paid by different transactions, are not, unless reeve made every one of those links itself: then link_receipt_payment on either one says they are two purchases.",
  }),
};

const ReceiptSchema = Schema.Struct({
  ...ReceiptHeader,
  lines: Schema.Array(ReceiptLineSchema),
  adjustments: Schema.Array(ReceiptAdjustmentSchema),
  payments: Schema.Array(ReceiptPaymentSchema),
  photos: Schema.Array(ReceiptPhotoSchema),
  status: ReceiptStatusSchema,
  autoApplied: Schema.Boolean.annotate({
    description:
      "It is applied, and the autoApplyReceipts setting applied it rather than a person.",
  }),
  warnings: Schema.Array(ReceiptWarningSchema),
});

export type Receipt = typeof ReceiptSchema.Type;

export { ReceiptSchema as Receipt };

const ReceiptSummarySchema = Schema.Struct({
  ...ReceiptHeader,
  photoCount: Schema.Int,
  payments: Schema.Array(
    Schema.Struct({ transactionId: Id, amount: ReceiptPaymentSchema.fields.amount }),
  ),
  status: ReceiptStatusSchema,
});

export type ReceiptSummary = typeof ReceiptSummarySchema.Type;

export { ReceiptSummarySchema as ReceiptSummary };

const ListedReceiptSchema = Schema.Struct({
  ...ReceiptSummarySchema.fields,
  paymentFound: Schema.Boolean.annotate({
    description:
      "Nothing pays it yet and a transaction likely does, by its amount, day and store: read suggest_receipt_matches and link one.",
  }),
});

export type ListedReceipt = typeof ListedReceiptSchema.Type;

export { ListedReceiptSchema as ListedReceipt };

const MatchCandidateSchema = Schema.Struct({
  transactionId: Id,
  date: Day,
  accountId: Id,
  account: Schema.String,
  payeeId: Schema.NullOr(Id),
  payee: Schema.NullOr(Schema.String),
  amount: Amount.annotate({
    description: "Register amount: negative for a payment. In minor units.",
  }),
  claimed: Amount.annotate({
    description: "What other receipts already claim of it, as money paid out. In minor units.",
  }),
  days: Schema.Int.annotate({
    description: "Days from the receipt to the transaction; negative before.",
  }),
  score: Schema.Number.annotate({
    description: "0 to 1; amount weighs half, date and payee a quarter each.",
  }),
  amountMatch: Schema.Literals(["exact", "tip"]),
  refused: Schema.Boolean.annotate({
    description: "A person said it does not pay this receipt: unlinked it, or ruled it out.",
  }),
  sure: Schema.Boolean.annotate({
    description:
      "Whether it surely pays the receipt: the exact amount, booked 1 day before to 3 days after (5 when the bank says when the card was used), at the same or a similar store or within 15 minutes of the receipt's time, never ruled out by hand, and the receipt is no possible duplicate. Only a sure one is linked by itself.",
  }),
  reasons: Schema.Array(Schema.String),
});

export type MatchCandidate = typeof MatchCandidateSchema.Type;

export { MatchCandidateSchema as MatchCandidate };

const SplitPreviewSchema = Schema.Struct({
  transactionId: Id,
  accountId: Id,
  amount: Amount.annotate({
    description: "The transaction's register amount, which the splits add up to. In minor units.",
  }),
  receiptIds: Schema.Array(Id),
  splits: Schema.Array(
    Schema.Struct({ categoryId: Schema.NullOr(Id), category: Schema.String, amount: Amount }),
  ).annotate({ description: "As the register enters them: negative for money going out." }),
  remainder: Schema.NullOr(
    Schema.Struct({ amount: Amount, categoryId: Schema.NullOr(Id) }),
  ).annotate({
    description:
      "Money on no receipt and the category it stays on (null: Uncategorized); in splits too.",
  }),
  spread: Schema.Boolean.annotate({
    description: "Money on no receipt (a tip, a fee) was spread over the receipt's categories.",
  }),
  applied: Schema.Boolean.annotate({
    description: "The transaction carries these splits already.",
  }),
});

export type SplitPreview = typeof SplitPreviewSchema.Type;

export { SplitPreviewSchema as SplitPreview };

const ReceiptLineInputSchema = Schema.Struct({
  text: Schema.String.annotate({ description: "The line as printed" }),
  code: nullable(Schema.String, "Article code or barcode as printed"),
  quantity: optional(Schema.Number, "How many, or how much in unit; 1 by default"),
  unit: nullable(ReceiptUnit, "The unit the receipt writes, if any"),
  unitPrice: nullable(Schema.Number, "Minor units per unit; fractions of a cent allowed"),
  lineTotal: optional(
    Amount,
    "Signed minor units (negative for a return); computed from quantity × unitPrice when left out",
  ),
  productId: nullable(Id, "Product id; left out, an exact alias for the store and text fills it"),
  itemCategoryId: nullable(Id, "Item category id; the product's applies when left out"),
  budgetCategoryId: nullable(Id, "Budget category id, overriding the item category's"),
  packSize: nullable(Schema.Number, "Product units one counted item holds (6 for a 6-pack)"),
  notes: nullable(Schema.String, "Notes"),
});

export type ReceiptLineInput = typeof ReceiptLineInputSchema.Type;

export { ReceiptLineInputSchema as ReceiptLineInput };

const Before = nullable(
  Id,
  "The id of the one to go before, or null for last; left out, it stays, or goes last when new",
);

const ReceiptLineChangeSchema = Schema.Struct({
  id: optional(Id, "The line to change; left out, this is a new line"),
  ...ReceiptLineInputSchema.fields,
  text: optional(Schema.String, "The line as printed; a new line needs it"),
  before: Before,
});

export type ReceiptLineChange = typeof ReceiptLineChangeSchema.Type;

export { ReceiptLineChangeSchema as ReceiptLineChange };

const ReceiptAdjustmentInputSchema = Schema.Struct({
  kind: AdjustmentKindSchema,
  amount: Amount.annotate({ description: "Signed: tax and tips add, discounts are negative" }),
  description: nullable(Schema.String, "As printed"),
});

export type ReceiptAdjustmentInput = typeof ReceiptAdjustmentInputSchema.Type;

export { ReceiptAdjustmentInputSchema as ReceiptAdjustmentInput };

const ReceiptAdjustmentChangeSchema = Schema.Struct({
  id: optional(Id, "The adjustment to change; left out, this is a new one"),
  kind: optional(AdjustmentKindSchema, "A new one needs it"),
  amount: optional(Amount, "Signed: tax and tips add, discounts are negative; a new one needs it"),
  description: ReceiptAdjustmentInputSchema.fields.description,
  before: Before,
});

export type ReceiptAdjustmentChange = typeof ReceiptAdjustmentChangeSchema.Type;

export { ReceiptAdjustmentChangeSchema as ReceiptAdjustmentChange };

export const ReceiptPaymentInput = Schema.Struct({
  transactionId: Id,
  amount: optional(
    Amount,
    "How much of the receipt it pays; by default what is left of the receipt, at most what the transaction has unclaimed",
  ),
});

const HeaderFields = {
  payee: nullable(
    Schema.String,
    "The store's name: the payee of the latest receipt printed so, else the payee of that name, which is created if new. With printedStore it is only the payee's name",
  ),
  payeeId: nullable(Id, "The store's payee id. It decides the payee, whatever name payee gives"),
  printedStore: nullable(
    Schema.String,
    "The store's name as the receipt prints it, which never decides the payee; left out, it is the payee name given",
  ),
  time: nullable(
    Time,
    "Time of day as printed, HH:MM. Give it whenever it is printed: some banks say when a card was used, and the two times find the right transaction",
  ),
  paidOutside: nullable(
    PaidOutsideSchema,
    "Say cash or elsewhere (another card or book) when no transaction in this book will ever pay it: it then waits for none. Linking a payment clears it",
  ),
  notes: nullable(Schema.String, "Notes"),
};

export const ReceiptInputFields = {
  ...HeaderFields,
  date: Day,
  total: Amount.annotate({
    description: "What was paid, in minor units; negative for a refund, never zero",
  }),
  externalId: nullable(
    Schema.String,
    "Your idempotency key: creating again with it returns the existing receipt",
  ),
  lines: optionalList(ReceiptLineInputSchema, "The printed lines, in order"),
  adjustments: optionalList(
    ReceiptAdjustmentInputSchema,
    "Tax, discounts, coupons, tips, deposits, fees, rounding",
  ),
  payments: optionalList(ReceiptPaymentInput, "Transactions that pay it"),
};

const ReceiptInputSchema = Schema.Struct(ReceiptInputFields);

export type ReceiptInput = typeof ReceiptInputSchema.Type;

export { ReceiptInputSchema as ReceiptInput };

const ReceiptId = IdField("Receipt id");

const receiptField = Schema.String.annotate({ description: "Receipt id", ...cli({ alias: "r" }) });

const CreateResult = Schema.Struct({
  receipt: ReceiptSchema,
  created: Schema.Boolean.annotate({
    description:
      "False when externalId named a receipt that already existed, which is returned as it is.",
  }),
  suggestions: Schema.Array(MatchCandidateSchema).annotate({
    description: "Transactions that may pay it, best first; empty once matched.",
  }),
});

const ReceiptPeriod = Schema.Struct({
  receipts: Schema.Int,
  spent: Amount.annotate({
    description:
      "What was paid on the receipts, tax and tips included, refunds taken off. In minor units.",
  }),
  refunds: Amount.annotate({
    description: "What the refunds among them gave back, as a positive amount. In minor units.",
  }),
  purchases: Schema.Int.annotate({ description: "The receipts with a total above zero." }),
  average: Amount.annotate({
    description: "What a purchase comes to on average, refunds left out. In minor units.",
  }),
});

const ReceiptOverviewSchema = Schema.Struct({
  total: Schema.Int.annotate({ description: "Every receipt in the book, whatever the range." }),
  earliest: Schema.NullOr(Day),
  firstTransaction: Schema.NullOr(Day).annotate({
    description:
      "The book's first transaction: nothing here can pay a receipt from long before it.",
  }),
  summary: Schema.Struct({ ...ReceiptPeriod.fields, previous: Schema.NullOr(ReceiptPeriod) }),
  months: Schema.Array(
    Schema.Struct({
      month: Schema.String,
      receipts: Schema.Int,
      spent: Amount,
      average: Amount,
      unfinished: Schema.Int,
      categories: Schema.Array(
        Schema.Struct({ id: Schema.NullOr(Id), name: Schema.String, spent: Amount }),
      ),
    }),
  ).annotate({
    description:
      "Twelve months up to this one. `unfinished`: its receipts not finished as they stand today.",
  }),
  pipeline: Schema.Struct({
    balance: Schema.Int,
    match: Schema.Int,
    categorize: Schema.Int,
    apply: Schema.Int,
    finished: Schema.Int,
  }).annotate({
    description:
      "The range's receipts by the first step each has not done; these add up to its receipts.",
  }),
  unfinished: Schema.Int.annotate({
    description: "Receipts not finished across the book, whatever the range.",
  }),
  stores: Schema.Array(
    Schema.Struct({
      id: Schema.NullOr(Id),
      name: Schema.String,
      spent: Amount,
      previous: Amount,
      receipts: Schema.Int,
      recorded: Amount.annotate({
        description: "What the ledger records as spent at this payee in the range. In minor units.",
      }),
    }),
  ).annotate({ description: "The stores in the range or the period before, most spent first." }),
  storeChoices: Schema.Array(Schema.Struct({ id: Id, name: Schema.String })).annotate({
    description: "Every store that has a receipt, for filtering.",
  }),
  categories: Schema.Array(
    Schema.Struct({
      id: Schema.NullOr(Id),
      name: Schema.String,
      spent: Amount,
      previous: Amount,
      lines: Schema.Int,
    }),
  ).annotate({
    description:
      "Top-level item categories, most spent first. Each receipt's total is spread over its lines, so tax and discounts travel with the items.",
  }),
  unitemized: Amount.annotate({
    description:
      "What the range's receipts without lines come to: it is in no category. In minor units.",
  }),
  coverage: Schema.Struct({
    recorded: Amount.annotate({
      description:
        "Spending the ledger records on expense categories in the range. In minor units.",
    }),
    covered: Amount.annotate({
      description: "The part of it that receipts' payments account for. In minor units.",
    }),
    unlinked: Amount.annotate({
      description:
        "What the range's receipts still have no payment for; it may be cash. In minor units.",
    }),
  }).annotate({
    description: "All by the transaction's day, except `unlinked`, which goes by the receipt's.",
  }),
  attention: Schema.Struct({
    off: Schema.Int,
    offAmount: Amount.annotate({
      description: "How far those receipts are off, added up by size. In minor units.",
    }),
    noLines: Schema.Int,
    noPayment: Schema.Int,
    paymentFound: Schema.Int.annotate({
      description: "Receipts nothing pays yet that a transaction likely does.",
    }),
    uncategorizedLines: Schema.Int,
    uncategorizedLineCount: Schema.Int.annotate({
      description: "How many lines those receipts have without a budget category.",
    }),
    unapplied: Schema.Int.annotate({
      description:
        "Paid receipts with every line categorized whose split is not on the transaction.",
    }),
    possibleDuplicates: Schema.Int.annotate({
      description: "Receipts that may be another one added twice; each of the pair counts.",
    }),
    lineMismatch: Schema.Int,
    old: Schema.Int,
    oldDays: Schema.Int.annotate({
      description: "A receipt is old when it is unfinished and dated more than this many days ago.",
    }),
  }).annotate({
    description: "Across the book, whatever the range; `list_receipts` with `check` lists each.",
  }),
});

export type ReceiptOverview = typeof ReceiptOverviewSchema.Type;

export { ReceiptOverviewSchema as ReceiptOverview };

const book = BookField;

export const receipts = {
  create_receipt: {
    description:
      "Add an itemized receipt in one call: header (store, date, total paid), lines, adjustments (tax, discounts, tips…) and optional payments (transaction ids). A line without productId takes the product of an exact alias for the store and text. A line's total is computed from quantity × unitPrice when left out; a given total that differs by more than a cent is a warning. With externalId, calling again returns the existing receipt (created: false). The receipt is linked to its transaction when exactly one is sure, now or when that transaction arrives, but never by itself while it may be a duplicate. A receipt that may already be in the book is still added: its duplicates then name the others, so read them before going on, and delete this one if it is the same purchase, since both count in item_spending. Returns the receipt with its computed status and, while nothing pays it, the transactions that may.",
    readonly: false,
    idempotent: true,
    input: Schema.Struct({ book, ...ReceiptInputFields }),
    success: CreateResult,
    error: inBook(),
    http: { method: "POST", path: "/books/:book/receipts" },
    cli: {
      command: ["receipts", "add"],
      description: "Add a receipt",
      examples: [
        {
          command:
            "reeve receipts add --payee Hofer --date 2026-10-10 --total 449 --lines lines.json",
          description: "Add a receipt with its lines from a JSON file",
        },
      ],
    },
  },
  get_receipt: {
    description:
      "Read a receipt with its lines (each with its effective item and budget category), adjustments, payments, photos, computed status and warnings.",
    readonly: true,
    input: Schema.Struct({ book, id: ReceiptId }),
    success: ReceiptSchema,
    error: inBook(),
    http: { method: "GET", path: "/books/:book/receipts/:id" },
    cli: { command: ["receipts", "show"], description: "Show a receipt" },
  },
  list_receipts: {
    description:
      "List receipts, newest first unless sort says otherwise, with their computed status. Filters combine: a date range, stores, the transaction that pays them, status flags, the step a receipt is at, an open check, an item category and text found in lines, notes or the store.",
    readonly: true,
    input: Schema.Struct({
      book,
      ...Range,
      payeeIds: optional(Ids("Only these stores (payee ids)"), "Only these stores (payee ids)"),
      unmatched: optional(
        Schema.Boolean,
        "Only receipts whose payments do not add up to the total",
      ),
      unbalanced: optional(
        Schema.Boolean,
        "Only receipts whose lines and adjustments miss the total",
      ),
      uncategorized: optional(Schema.Boolean, "Only receipts with lines without a budget category"),
      unapplied: optional(
        Schema.Boolean,
        "Only matched receipts whose split is not on the transaction",
      ),
      query: optional(Schema.String, "Text in a line, the notes or the store").annotate(
        cli({ alias: "q" }),
      ),
      noStore: optional(Schema.Boolean, "Receipts without a store, as well as any in payeeIds"),
      stage: optional(
        Schema.Literals([...RECEIPT_STAGES, "unfinished"]),
        "Only receipts at this step: the first of balance, match, categorize, apply they have not done, finished when all are; unfinished is any but finished",
      ),
      transaction: optional(Id, "Only the receipts this transaction pays"),
      check: optional(
        Schema.Literals(RECEIPT_CHECKS),
        "Only receipts failing this check of receipt_activity's attention",
      ),
      itemCategoryId: optional(Id, "Only receipts with a line in this item category or under it"),
      noItemCategory: optional(Schema.Boolean, "Only receipts with a line without item category"),
      sort: optional(Schema.Literals(RECEIPT_SORTS), "Sort by this; the default is date"),
      descending: optional(Schema.Boolean, "Sort from high to low; the default for date"),
      ...Paging,
    }),
    success: Schema.Struct({ receipts: Schema.Array(ListedReceiptSchema), total: Schema.Int }),
    error: inBook(),
    http: { method: "GET", path: "/books/:book/receipts" },
    cli: { command: ["receipts", "list"], aliases: ["ls"], description: "List receipts" },
  },
  receipt_activity: {
    description:
      "What receipts say for a range and the period before it: counts and spending (what was paid, tax and tips included, refunds taken off; average over purchases only), twelve months of them, the pipeline (each receipt at the first step it has not done), top stores and item categories, how much of the spending the ledger records has receipts behind it, and open checks across the whole book.",
    readonly: true,
    input: Schema.Struct({
      book,
      since: optional(Day, "First day of the range; all time when left out"),
      until: optional(Day, "Last day of the range; open-ended when left out"),
    }),
    success: ReceiptOverviewSchema,
    error: inBook(),
    http: { method: "GET", path: "/books/:book/receipts/activity" },
    cli: { command: ["receipts", "activity"], description: "Receipt activity for a range" },
  },
  update_receipt: {
    description:
      "Change a receipt in one write and one undo step: its header (payee, printed store, date, time, total, paidOutside, notes, externalId), its lines and its adjustments. What is left out stays. In lines and adjustments an entry with an id changes only the fields it names, one without an id is new, taken as create_receipt takes it, and before places it. Only removeLines and removeAdjustments delete one. Changing the quantity or unitPrice of a line that has a unit price computes its total again, unless lineTotal is given; without a unit price the total stays. Sending back the header get_receipt answered changes nothing. An id that is not on this receipt is refused, and a refusal changes nothing.",
    readonly: false,
    input: Schema.Struct({
      book,
      id: ReceiptId,
      ...HeaderFields,
      payee: nullable(
        Schema.String,
        "The right store's name, when the receipt has the wrong one: the payee of that name, else of the latest other receipt printed so, else a new payee. The name of the payee it has changes nothing. null takes the store and its printed name off, unless payeeId names one",
      ),
      printedStore: nullable(
        Schema.String,
        "The store's name as the receipt prints it; it changes only that text, never the payee",
      ),
      date: optional(Day, "Day of the purchase"),
      total: optional(Amount, "What was paid; negative for a refund, never zero"),
      externalId: nullable(Schema.String, "Idempotency key"),
      lines: optionalList(ReceiptLineChangeSchema, "Lines to change or add, in order"),
      removeLines: optional(Ids("Ids of lines to delete"), "Ids of lines to delete"),
      adjustments: optionalList(
        ReceiptAdjustmentChangeSchema,
        "Adjustments to change or add, in order",
      ),
      removeAdjustments: optional(
        Ids("Ids of adjustments to delete"),
        "Ids of adjustments to delete",
      ),
    }),
    success: ReceiptSchema,
    error: inBook(),
    http: { method: "PATCH", path: "/books/:book/receipts/:id" },
    cli: { command: ["receipts", "update"], description: "Change a receipt" },
  },
  delete_receipt: {
    description:
      "Delete a receipt with its lines, adjustments, payment links and photos (its folder). Its transactions stay as they are.",
    readonly: false,
    destructive: true,
    input: Schema.Struct({ book, id: ReceiptId }),
    success: Schema.Struct({ deleted: Id }),
    error: inBook(),
    http: { method: "DELETE", path: "/books/:book/receipts/:id" },
    cli: { command: ["receipts", "delete"], description: "Delete a receipt" },
  },

  suggest_receipt_matches: {
    description:
      "Transactions that may pay a receipt, best first: on asset or liability accounts, dated 3 days before to 10 days after it, for what the receipt still needs paid (exactly, or up to 30% more: a tip), not fully claimed by other receipts, scored by amount, date distance, the time the bank says the card was used and payee similarity, with reasons.",
    readonly: true,
    input: Schema.Struct({
      book,
      id: ReceiptId,
      limit: optional(Schema.Int, "At most this many; 10 by default"),
    }),
    success: Schema.Array(MatchCandidateSchema),
    error: inBook(),
    http: { method: "GET", path: "/books/:book/receipts/:id/matches" },
    cli: {
      command: ["receipts", "matches"],
      description: "Suggest transactions that pay a receipt",
    },
  },
  link_receipt_payment: {
    description:
      "Record that a transaction pays a receipt, or change how much. On a pair reeve linked itself, it confirms the link (linkedBy becomes person). amount defaults to what is left of the receipt, at most what the transaction has unclaimed; with nothing left it is refused rather than made up. When the receipt's payee is still just its printed name and the transaction's payee has a similar one, this receipt takes that payee; its old payee goes once nothing uses it.",
    readonly: false,
    idempotent: true,
    input: Schema.Struct({
      book,
      receipt: receiptField,
      transaction: Schema.String.annotate({
        description: "Transaction id",
        ...cli({ alias: "t" }),
      }),
      amount: ReceiptPaymentInput.fields.amount,
    }),
    success: ReceiptSchema,
    error: inBook(),
    http: { method: "POST", path: "/books/:book/receipts/:receipt/payments" },
    cli: { command: ["receipts", "link"], description: "Link a transaction that pays a receipt" },
  },
  unlink_receipt_payment: {
    description:
      "Say that a transaction does not pay a receipt: unlink it, or rule out one that was only suggested. The transaction is not changed. The pair is remembered: nothing links the two by itself again, only link_receipt_payment or apply_receipt_to_transaction.",
    readonly: false,
    idempotent: true,
    input: Schema.Struct({
      book,
      receipt: receiptField,
      transaction: Schema.String.annotate({
        description: "Transaction id",
        ...cli({ alias: "t" }),
      }),
    }),
    success: ReceiptSchema,
    error: inBook(),
    http: { method: "POST", path: "/books/:book/receipts/:receipt/payments/unlink" },
    cli: { command: ["receipts", "unlink"], description: "Unlink a transaction from a receipt" },
  },
  auto_match_receipts: {
    description:
      "Link every receipt without payments to its transaction when exactly one candidate is sure (see sure of suggest_receipt_matches) and no other receipt wants it. This happens by itself when a receipt or a transaction is added or corrected, and for every waiting receipt after each bank sync or import; run it to look again now. A pair that was ruled out by hand is never linked by this, only by link_receipt_payment. Neither is a receipt that may be a duplicate (see its duplicates): it is reported as ambiguous. Reports what it linked and what is ambiguous.",
    readonly: false,
    input: Schema.Struct({ book, ...Range }),
    success: Schema.Struct({
      linked: Schema.Array(Schema.Struct({ receiptId: Id, transactionId: Id, amount: Amount })),
      ambiguous: Schema.Array(Schema.Struct({ receiptId: Id, transactionIds: Schema.Array(Id) })),
      unmatched: Schema.Array(Id).annotate({
        description: "Receipts without payments and without a sure candidate.",
      }),
    }),
    error: inBook(),
    http: { method: "POST", path: "/books/:book/receipts/auto-match" },
    cli: { command: ["receipts", "auto-match"], description: "Link receipts to sure transactions" },
  },
  transactions_with_receipts: {
    description:
      "Which transactions have receipts, for a register to mark: each transaction id with its receipt ids and whether its split is applied. Filter by account and date range.",
    readonly: true,
    input: Schema.Struct({
      book,
      account: optional(Id, "Only transactions with a posting in this account"),
      ...Range,
    }),
    success: Schema.Array(
      Schema.Struct({ transactionId: Id, receiptIds: Schema.Array(Id), applied: Schema.Boolean }),
    ),
    error: inBook(),
    http: { method: "GET", path: "/books/:book/receipts/transactions" },
  },

  receipt_split_preview: {
    description:
      "The split apply_receipt_to_transaction would write on a linked transaction, without writing: one line per budget category, each its line totals plus a proportional share of adjustments, scaled so they add up to the bank's amount.",
    readonly: true,
    input: Schema.Struct({
      book,
      id: ReceiptId,
      transaction: optional(Id, "The linked transaction; required when there are several"),
      remainderCategory: nullable(Id, "Where money on no receipt goes"),
    }),
    success: SplitPreviewSchema,
    error: inBook(),
    http: { method: "GET", path: "/books/:book/receipts/:id/split" },
    cli: { command: ["receipts", "preview"], description: "Preview a receipt's split" },
  },
  apply_receipt_to_transaction: {
    description:
      "Rewrite the category side of the receipt's transactions as one split line per budget category (see receipt_split_preview). With transaction, only that one, linked first if it is not. Money on no receipt: up to 30% on a single receipt is spread over its categories (a tip, a fee); otherwise it stays on the transaction's current single category, or remainderCategory. Refuses when a line has no budget category.",
    readonly: false,
    idempotent: true,
    input: Schema.Struct({
      book,
      id: ReceiptId,
      transaction: optional(Id, "One linked transaction; all of them when left out"),
      remainderCategory: nullable(Id, "Where money on no receipt goes"),
    }),
    success: Schema.Struct({ receipt: ReceiptSchema, transactions: Schema.Array(Transaction) }),
    error: inBook(),
    http: { method: "POST", path: "/books/:book/receipts/:id/apply" },
    cli: {
      command: ["receipts", "apply"],
      description: "Split a receipt's transaction by category",
    },
  },

  attach_receipt_photo: {
    description:
      "Attach a photo (or PDF) of a receipt: a file on this computer by path, or base64 content, best with a fileName. Its bytes say what kind it is, whatever its name. It is copied into the receipts folder; a HEIC or TIFF becomes a JPEG there, which needs macOS. A file the receipt already has changes nothing and returns that photo. A file on another receipt of the same day and total is refused, as most likely the same receipt added twice, until each is linked to its own transaction.",
    readonly: false,
    opensOwnWrites: true,
    input: Schema.Struct({
      book,
      receipt: receiptField,
      path: optional(Schema.String, "A file on this computer").annotate(cli({ positional: true })),
      content: optional(Schema.String, "The file's bytes as base64, instead of path"),
      fileName: optional(Schema.String, "The file's name, with content"),
    }),
    success: ReceiptPhotoSchema,
    error: inBook(),
    http: { method: "POST", path: "/books/:book/receipts/:receipt/photos" },
    cli: { command: ["receipts", "attach"], description: "Attach a photo to a receipt" },
  },
  get_receipt_photo: {
    description:
      "A receipt photo's file path, and with content its bytes as base64 (files up to 5 MB). The server streams the bytes at GET /api/books/:book/receipt-photos/:id/file.",
    readonly: true,
    input: Schema.Struct({
      book,
      id: IdField("Photo id"),
      content: optional(Schema.Boolean, "Include the bytes as base64"),
    }),
    success: Schema.Struct({ ...ReceiptPhotoSchema.fields, content: Schema.NullOr(Schema.String) }),
    error: inBook(),
    http: { method: "GET", path: "/books/:book/receipt-photos/:id" },
  },
  delete_receipt_photo: {
    description: "Remove a photo from a receipt and its file from the receipts folder.",
    readonly: false,
    destructive: true,
    input: Schema.Struct({ book, id: IdField("Photo id") }),
    success: Schema.Struct({ deleted: Id }),
    error: inBook(),
    http: { method: "DELETE", path: "/books/:book/receipt-photos/:id" },
    cli: { command: ["receipts", "delete-photo"], description: "Delete a receipt photo" },
  },
} satisfies Record<string, Operation>;
