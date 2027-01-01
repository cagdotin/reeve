import { Schema } from "effect";
import { Amount, Day, Id, Transaction } from "../domain.ts";
import { BookField, IdField, cli, inBook } from "../operation.ts";
import type { Operation } from "../operation.ts";
import { RECEIPT_STAGES, UNITS } from "../receipts.ts";

const ReceiptUnitSchema = Schema.Literals(UNITS).annotate({
  description: "piece, pack, g, kg, ml, l, oz, lb or fl_oz",
});

export type ReceiptUnit = typeof ReceiptUnitSchema.Type;

export { ReceiptUnitSchema as ReceiptUnit };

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

const nullable = <S extends Schema.Top>(schema: S, description: string) =>
  Schema.optionalKey(Schema.NullOr(schema)).annotate({ description });

const optional = <S extends Schema.Top>(schema: S, description: string) =>
  Schema.optionalKey(schema).annotate({ description });

const ReceiptLineSchema = Schema.Struct({
  id: Id,
  receiptId: Id,
  position: Schema.Int,
  text: Schema.String.annotate({ description: "As printed." }),
  code: Schema.NullOr(Schema.String),
  quantity: Schema.Number,
  unit: Schema.NullOr(ReceiptUnitSchema),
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
  matched: Schema.Boolean.annotate({ description: "Linked payments add up to the total." }),
  categorized: Schema.Boolean.annotate({
    description: "Every line resolves to a budget category (and there is a line).",
  }),
  applied: Schema.Boolean.annotate({
    description: "Every linked transaction carries the receipt's split.",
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
  notes: Schema.NullOr(Schema.String),
  externalId: Schema.NullOr(Schema.String),
  createdAt: Schema.Int,
  duplicates: Schema.Array(Id).annotate({
    description:
      "Other receipts that may be this one added twice: the same day and total, and the same or a similar store (or one without a store). Two receipts that are both paid in full, or paid by different transactions, never are.",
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
  transactionIds: Schema.Array(Id),
  status: ReceiptStatusSchema,
});

export type ReceiptSummary = typeof ReceiptSummarySchema.Type;

export { ReceiptSummarySchema as ReceiptSummary };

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
  sure: Schema.Boolean.annotate({
    description:
      "Whether it surely pays the receipt: exact, within 3 days, same or similar payee, never unlinked from it by hand, and the receipt is no possible duplicate. Only a sure one is linked by itself.",
  }),
  reasons: Schema.Array(Schema.String),
});

export type MatchCandidate = typeof MatchCandidateSchema.Type;

export { MatchCandidateSchema as MatchCandidate };

const ItemCategorySchema = Schema.Struct({
  id: Id,
  name: Schema.String,
  parentId: Schema.NullOr(Id),
  budgetCategoryId: Schema.NullOr(Id),
  effectiveBudgetCategoryId: Schema.NullOr(Id).annotate({
    description: "Its own budget category, else the nearest ancestor's.",
  }),
  hidden: Schema.Boolean,
  sortOrder: Schema.Int,
  depth: Schema.Int.annotate({ description: "0 at the top." }),
});

export type ItemCategory = typeof ItemCategorySchema.Type;

export { ItemCategorySchema as ItemCategory };

export const LastPrice = Schema.Struct({
  date: Day,
  payeeId: Schema.NullOr(Id),
  payee: Schema.NullOr(Schema.String),
  lineTotal: Amount,
  quantity: Schema.Number,
  unit: Schema.NullOr(ReceiptUnitSchema),
  pricePerBase: Schema.NullOr(Schema.Number).annotate({
    description:
      "Minor units per one of the product's unit; null when the line cannot be measured in it.",
  }),
});

const ProductSchema = Schema.Struct({
  id: Id,
  name: Schema.String,
  parentId: Schema.NullOr(Id),
  itemCategoryId: Schema.NullOr(Id),
  effectiveItemCategoryId: Schema.NullOr(Id).annotate({
    description: "Its own item category, else a parent product's.",
  }),
  unit: ReceiptUnitSchema,
  size: Schema.NullOr(Schema.Number),
  sizeUnit: Schema.NullOr(ReceiptUnitSchema),
  notes: Schema.NullOr(Schema.String),
  archived: Schema.Boolean,
  purchaseCount: Schema.Int,
  lastPrice: Schema.NullOr(LastPrice),
});

export type Product = typeof ProductSchema.Type;

export { ProductSchema as Product };

const ProductAliasSchema = Schema.Struct({
  id: Id,
  productId: Id,
  product: Schema.String,
  payeeId: Schema.NullOr(Id).annotate({ description: "The store; null for any store." }),
  payee: Schema.NullOr(Schema.String),
  text: Schema.String.annotate({ description: "As printed." }),
  key: Schema.String.annotate({
    description: "What lines match by: trimmed, spaces collapsed, lower case.",
  }),
  code: Schema.NullOr(Schema.String),
  packSize: Schema.NullOr(Schema.Number),
  rejected: Schema.Boolean,
});

export type ProductAlias = typeof ProductAliasSchema.Type;

export { ProductAliasSchema as ProductAlias };

const ProductSuggestionSchema = Schema.Struct({
  productId: Id,
  product: Schema.String,
  score: Schema.Number.annotate({ description: "0 to 1; 1 for an exact alias." }),
  reason: Schema.Literals(["alias", "store-alias", "code", "name", "alias-text"]),
  matched: Schema.String.annotate({ description: "The name or alias text that matched." }),
});

export type ProductSuggestion = typeof ProductSuggestionSchema.Type;

export { ProductSuggestionSchema as ProductSuggestion };

const PricePointSchema = Schema.Struct({
  lineId: Id,
  receiptId: Id,
  productId: Id,
  date: Day,
  payeeId: Schema.NullOr(Id),
  payee: Schema.NullOr(Schema.String),
  quantity: Schema.Number,
  unit: Schema.NullOr(ReceiptUnitSchema),
  lineTotal: Amount,
  unitPrice: Schema.NullOr(Schema.Number),
  pricePerBase: Schema.NullOr(Schema.Number).annotate({
    description:
      "Minor units per one of the product's unit; null when the line cannot be measured in it.",
  }),
});

export type PricePoint = typeof PricePointSchema.Type;

export { PricePointSchema as PricePoint };

const ProductActivitySchema = Schema.Struct({
  id: Id,
  name: Schema.String,
  parentId: Schema.NullOr(Id),
  itemCategoryId: Schema.NullOr(Id).annotate({
    description: "Its own item category, else a parent product's.",
  }),
  unit: ReceiptUnitSchema,
  size: Schema.NullOr(Schema.Number),
  sizeUnit: Schema.NullOr(ReceiptUnitSchema),
  archived: Schema.Boolean,
  kinds: Schema.Int.annotate({ description: "Products directly under it." }),
  spent: Amount.annotate({
    description:
      "Its own lines' share of what their receipts paid, as item_spending allocates it. In minor units.",
  }),
  previousSpent: Amount,
  purchases: Schema.Int.annotate({ description: "Its own lines in the range." }),
  totalPurchases: Schema.Int.annotate({ description: "Its own lines, ever." }),
  rollup: Schema.Struct({
    spent: Amount,
    previousSpent: Amount,
    purchases: Schema.Int,
    totalPurchases: Schema.Int,
    lastBought: Schema.NullOr(Day),
  }).annotate({
    description: "The product and those under it, so a parent's row counts its kinds once.",
  }),
  prices: Schema.Array(Schema.Struct({ date: Day, price: Schema.Number })).annotate({
    description:
      "Recent prices per its unit, its kinds' too, oldest first; unmeasurable lines are left out.",
  }),
  change: Schema.NullOr(
    Schema.Struct({
      before: Schema.Number,
      latest: Schema.Number,
      changePct: Schema.Number,
      date: Day,
      payee: Schema.NullOr(Schema.String),
    }),
  ).annotate({
    description:
      "Its own latest price against the reference, as price_changes reads it; null if unmoved.",
  }),
  unmeasured: Schema.Int.annotate({
    description: "Its own lines that cannot be measured in its unit, so have no price.",
  }),
  duplicates: Schema.Array(Id).annotate({
    description:
      "Active products that are likely the same thing: the same name, or an alias naming both.",
  }),
  aliases: Schema.Array(Schema.String).annotate({
    description: "Its aliases that are not rejected, normalized, so a search can find it by them.",
  }),
}).annotate({
  description: "A product in a range: its own lines, and with the products under it in `rollup`.",
});

export type ProductActivity = typeof ProductActivitySchema.Type;

export { ProductActivitySchema as ProductActivity };

const ProductMoverSchema = Schema.Struct({
  id: Id,
  name: Schema.String,
  unit: ReceiptUnitSchema,
  before: Schema.Number,
  latest: Schema.Number,
  changePct: Schema.Number,
  date: Day,
  payee: Schema.NullOr(Schema.String),
});

export type ProductMover = typeof ProductMoverSchema.Type;

export { ProductMoverSchema as ProductMover };

const ProductActivityTotals = Schema.Struct({
  products: Schema.Int.annotate({ description: "Distinct products with a line in the range." }),
  spent: Amount.annotate({
    description:
      "Every line, assigned or not: item_spending's total for the same days. In minor units.",
  }),
  purchases: Schema.Int.annotate({ description: "Lines in the range." }),
});

const ProductOverviewSchema = Schema.Struct({
  products: Schema.Array(ProductActivitySchema).annotate({
    description: "Every product, bought or not, with its figures for the range.",
  }),
  earliest: Schema.NullOr(Day).annotate({ description: "First day with a line, assigned or not." }),
  summary: Schema.Struct({
    ...ProductActivityTotals.fields,
    unassignedSpent: Amount.annotate({
      description: "Of `spent`, what lines without a product took. In minor units.",
    }),
    archivedSpent: Amount.annotate({
      description:
        "Of `spent`, what archived products took, and how many of `products` they are. In minor units.",
    }),
    archivedProducts: Schema.Int,
    previous: Schema.NullOr(ProductActivityTotals).annotate({
      description: "The same days before the range; null over all time.",
    }),
  }),
  months: Schema.Array(
    Schema.Struct({
      ...ProductActivityTotals.fields,
      month: Schema.String,
      unassigned: Schema.Int,
    }),
  ),
  movers: Schema.Struct({
    dearer: Schema.Array(ProductMoverSchema),
    cheaper: Schema.Array(ProductMoverSchema),
    dearerCount: Schema.Int,
    cheaperCount: Schema.Int,
  }).annotate({
    description:
      "Active products whose latest price rose or fell: the largest five and how many in all.",
  }),
  categories: Schema.Array(
    Schema.Struct({
      id: Schema.NullOr(Id),
      name: Schema.String,
      spent: Amount,
      previousSpent: Amount,
      lines: Schema.Int,
    }),
  ).annotate({
    description: "Spending in the range by each line's effective item category; null id is none.",
  }),
  attention: Schema.Struct({
    unassigned: Schema.Int.annotate({ description: "Lines without a product." }),
    named: Schema.Int.annotate({
      description: "Of those, lines whose text or code is exactly a product's name or an alias.",
    }),
    uncategorized: Schema.Int.annotate({
      description: "Active products with lines and no item category.",
    }),
    duplicates: Schema.Int.annotate({ description: "Active products in a likely duplicate." }),
    unmeasured: Schema.Int.annotate({
      description: "Active products with lines that cannot be measured in their unit.",
    }),
  }).annotate({ description: "Open problems across the book, whatever the range." }),
});

export type ProductOverview = typeof ProductOverviewSchema.Type;

export { ProductOverviewSchema as ProductOverview };

const ProductSummarySchema = Schema.Struct({
  unit: ReceiptUnitSchema,
  spent: Amount.annotate({
    description: "All these are the product with those under it, ever. In minor units.",
  }),
  purchases: Schema.Int,
  firstBought: Schema.NullOr(Day),
  lastBought: Schema.NullOr(Day),
  intervalDays: Schema.NullOr(Schema.Number).annotate({
    description: "Average days between days bought; null with fewer than three such days.",
  }),
  quantity: Schema.Number.annotate({
    description: "How much was bought, in `unit`, over lines that can be measured in it.",
  }),
  unmeasured: Schema.Int,
  months: Schema.Array(
    Schema.Struct({
      month: Schema.String,
      spent: Amount,
      purchases: Schema.Int,
      quantity: Schema.Number,
    }),
  ),
  kinds: Schema.Array(
    Schema.Struct({
      id: Id,
      name: Schema.String,
      archived: Schema.Boolean,
      spent: Amount,
      purchases: Schema.Int,
      lastBought: Schema.NullOr(Day),
    }),
  ).annotate({ description: "Each product directly under it, with those under that." }),
});

export type ProductSummary = typeof ProductSummarySchema.Type;

export { ProductSummarySchema as ProductSummary };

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
  unit: nullable(ReceiptUnitSchema, "The unit the receipt writes, if any"),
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

export const ReceiptAdjustmentInput = Schema.Struct({
  kind: AdjustmentKindSchema,
  amount: Amount.annotate({ description: "Signed: tax and tips add, discounts are negative" }),
  description: nullable(Schema.String, "As printed"),
});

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
    "The store's name as printed: the payee of the latest receipt with that printed name, else the payee of that name, which is created if new",
  ),
  payeeId: nullable(
    Id,
    "The store's payee id. It decides the payee; with it, payee only records the printed name",
  ),
  time: nullable(Time, "Time of day as printed, HH:MM"),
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
  lines: optional(Schema.Array(ReceiptLineInputSchema), "The printed lines, in order"),
  adjustments: optional(
    Schema.Array(ReceiptAdjustmentInput),
    "Tax, discounts, coupons, tips, deposits, fees, rounding",
  ),
  payments: optional(Schema.Array(ReceiptPaymentInput), "Transactions that pay it"),
};

const ReceiptInputSchema = Schema.Struct(ReceiptInputFields);

export type ReceiptInput = typeof ReceiptInputSchema.Type;

export { ReceiptInputSchema as ReceiptInput };

const ReceiptId = IdField("Receipt id");

const receiptField = Schema.String.annotate({ description: "Receipt id", ...cli({ alias: "r" }) });

const Ids = (description: string) => Schema.Array(Schema.String).annotate({ description });

const Paging = {
  limit: optional(Schema.Int, "At most this many; 100 by default"),
  offset: optional(Schema.Int, "Skip this many"),
};

const Range = {
  from: optional(Day, "First day included"),
  to: optional(Day, "Last day included"),
};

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

const ProductFields = {
  parentId: nullable(Id, "A more generic product it is a kind of"),
  itemCategoryId: nullable(Id, "Item category id"),
  unit: optional(ReceiptUnitSchema, "What its prices are normalised to (piece by default)"),
  size: nullable(Schema.Number, "What one piece holds, in sizeUnit (1 for a 1 l bottle)"),
  sizeUnit: nullable(ReceiptUnitSchema, "The unit of size"),
  notes: nullable(Schema.String, "Notes"),
};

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
    uncategorizedLines: Schema.Int,
    uncategorizedLineCount: Schema.Int.annotate({
      description: "How many lines those receipts have without a budget category.",
    }),
    unapplied: Schema.Int,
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
      description: "Add a receipt's header (add lines with receipts import or MCP)",
    },
  },
  import_receipts: {
    description:
      "Create receipts from a JSON file (or its text): one receipt or an array, each shaped as create_receipt's input. Each is created as create_receipt would, idempotent by externalId, all in one step.",
    readonly: false,
    idempotent: true,
    input: Schema.Struct({
      book,
      path: optional(Schema.String, "A JSON file on this computer").annotate(
        cli({ positional: true }),
      ),
      content: optional(Schema.String, "The JSON text, instead of a path"),
    }),
    success: Schema.Array(CreateResult),
    error: inBook(),
    http: { method: "POST", path: "/books/:book/receipts/import" },
    cli: {
      command: ["receipts", "import"],
      description: "Create receipts from a JSON file",
      examples: [
        {
          command: "reeve receipts import receipt.json",
          description: "Add a receipt with its lines from JSON",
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
      "List receipts, newest first unless sort says otherwise, with their computed status. Filters combine: a date range, stores, status flags, the step a receipt is at, an open check, an item category and text found in lines, notes or the store.",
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
    success: Schema.Struct({ receipts: Schema.Array(ReceiptSummarySchema), total: Schema.Int }),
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
    description: "Change a receipt's header: store, date, time, total, notes or externalId.",
    readonly: false,
    idempotent: true,
    input: Schema.Struct({
      book,
      id: ReceiptId,
      ...HeaderFields,
      payee: nullable(
        Schema.String,
        "The right store's name, when the receipt has the wrong one: the payee of that name, else of the latest other receipt printed so, else a new payee. The printed name stays; give payeeId too to correct that",
      ),
      date: optional(Day, "Day of the purchase"),
      total: optional(Amount, "What was paid; negative for a refund, never zero"),
      externalId: nullable(Schema.String, "Idempotency key"),
    }),
    success: ReceiptSchema,
    error: inBook(),
    http: { method: "PATCH", path: "/books/:book/receipts/:id" },
    cli: { command: ["receipts", "update"], description: "Change a receipt's header" },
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
  add_receipt_lines: {
    description:
      "Add lines to a receipt, at the end or before another line, as create_receipt takes them (aliases fill products).",
    readonly: false,
    input: Schema.Struct({
      book,
      receipt: receiptField,
      lines: Schema.Array(ReceiptLineInputSchema),
      before: nullable(Id, "The line to insert before; last when left out"),
    }),
    success: ReceiptSchema,
    error: inBook(),
    http: { method: "POST", path: "/books/:book/receipts/:receipt/lines" },
  },
  update_receipt_line: {
    description:
      "Change a receipt line. Changing quantity or unitPrice without lineTotal computes the total again.",
    readonly: false,
    idempotent: true,
    input: Schema.Struct({
      book,
      id: IdField("Line id"),
      text: optional(Schema.String, "The line as printed"),
      code: ReceiptLineInputSchema.fields.code,
      quantity: ReceiptLineInputSchema.fields.quantity,
      unit: ReceiptLineInputSchema.fields.unit,
      unitPrice: ReceiptLineInputSchema.fields.unitPrice,
      lineTotal: optional(Amount, "Signed minor units"),
      productId: nullable(Id, "Product id"),
      itemCategoryId: ReceiptLineInputSchema.fields.itemCategoryId,
      budgetCategoryId: ReceiptLineInputSchema.fields.budgetCategoryId,
      packSize: ReceiptLineInputSchema.fields.packSize,
      notes: ReceiptLineInputSchema.fields.notes,
    }),
    success: ReceiptSchema,
    error: inBook(),
    http: { method: "PATCH", path: "/books/:book/receipt-lines/:id" },
    cli: { command: ["receipts", "update-line"], description: "Change a receipt line" },
  },
  delete_receipt_lines: {
    description: "Delete lines of one receipt.",
    readonly: false,
    destructive: true,
    input: Schema.Struct({ book, receipt: receiptField, ids: Ids("Line ids") }),
    success: ReceiptSchema,
    error: inBook(),
    http: { method: "POST", path: "/books/:book/receipts/:receipt/lines/delete" },
    cli: { command: ["receipts", "delete-lines"], description: "Delete receipt lines" },
  },
  reorder_receipt_lines: {
    description: "Put a receipt's lines in this order; lines left out follow in their order.",
    readonly: false,
    idempotent: true,
    input: Schema.Struct({ book, receipt: receiptField, ids: Ids("Line ids in order") }),
    success: ReceiptSchema,
    error: inBook(),
    http: { method: "POST", path: "/books/:book/receipts/:receipt/lines/reorder" },
  },
  add_receipt_adjustment: {
    description: "Add tax, a discount, a coupon, a tip, a deposit, a fee or rounding to a receipt.",
    readonly: false,
    input: Schema.Struct({ book, receipt: receiptField, ...ReceiptAdjustmentInput.fields }),
    success: ReceiptSchema,
    error: inBook(),
    http: { method: "POST", path: "/books/:book/receipts/:receipt/adjustments" },
    cli: { command: ["receipts", "adjust"], description: "Add an adjustment (tax, discount…)" },
  },
  update_receipt_adjustment: {
    description: "Change a receipt adjustment.",
    readonly: false,
    idempotent: true,
    input: Schema.Struct({
      book,
      id: IdField("Adjustment id"),
      kind: optional(AdjustmentKindSchema, "Kind"),
      amount: optional(Amount, "Signed amount"),
      description: nullable(Schema.String, "As printed"),
    }),
    success: ReceiptSchema,
    error: inBook(),
    http: { method: "PATCH", path: "/books/:book/receipt-adjustments/:id" },
  },
  delete_receipt_adjustment: {
    description: "Delete a receipt adjustment.",
    readonly: false,
    destructive: true,
    input: Schema.Struct({ book, id: IdField("Adjustment id") }),
    success: ReceiptSchema,
    error: inBook(),
    http: { method: "DELETE", path: "/books/:book/receipt-adjustments/:id" },
  },

  suggest_receipt_matches: {
    description:
      "Transactions that may pay a receipt, best first: on asset or liability accounts, dated 3 days before to 10 days after it, for what the receipt still needs paid (exactly, or up to 30% more: a tip), not fully claimed by other receipts, scored by amount, date distance and payee similarity, with reasons.",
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
      "Record that a transaction pays a receipt, or change how much. amount defaults to what is left of the receipt, at most what the transaction has unclaimed; with nothing left it is refused rather than made up. When the receipt's payee is still just its printed name and the transaction's payee has a similar one, this receipt takes that payee; its old payee goes once nothing uses it.",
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
      "Remove a transaction from a receipt's payments; the transaction is not changed. The pair is remembered: nothing links the two by itself again, only link_receipt_payment or apply_receipt_to_transaction.",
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
      "Link every receipt without payments to its transaction when exactly one candidate is sure (same amount, within 3 days, same or similar payee) and no other receipt wants it. This happens by itself when a receipt or a transaction is added or corrected; run it for what was left, such as receipts ambiguous before. A pair that was unlinked by hand is never linked again by this, only by link_receipt_payment. Neither is a receipt that may be a duplicate (see its duplicates): it is reported as ambiguous. Reports what it linked and what is ambiguous.",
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
  list_transaction_receipts: {
    description: "The receipts a transaction pays, with how much of each.",
    readonly: true,
    input: Schema.Struct({ book, transaction: IdField("Transaction id") }),
    success: Schema.Array(
      Schema.Struct({ ...ReceiptSummarySchema.fields, paidByTransaction: Amount }),
    ),
    error: inBook(),
    http: { method: "GET", path: "/books/:book/transactions/:transaction/receipts" },
    cli: { command: ["receipts", "of"], description: "The receipts a transaction pays" },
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
  list_receipt_photos: {
    description: "A receipt's photos with their files' paths.",
    readonly: true,
    input: Schema.Struct({ book, receipt: IdField("Receipt id") }),
    success: Schema.Array(ReceiptPhotoSchema),
    error: inBook(),
    http: { method: "GET", path: "/books/:book/receipts/:receipt/photos" },
    cli: { command: ["receipts", "photos"], description: "List a receipt's photos" },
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

  list_item_categories: {
    description:
      "The item categories (what things are: Dairy, Produce…) in tree order, each with its default budget category and the one it gets from its ancestors.",
    readonly: true,
    input: Schema.Struct({ book }),
    success: Schema.Array(ItemCategorySchema),
    error: inBook(),
    http: { method: "GET", path: "/books/:book/item-categories" },
    cli: { command: ["items", "categories"], description: "List item categories" },
  },
  create_item_category: {
    description:
      "Create an item category, under parentId or at the top, before a sibling or last, with an optional default budget category.",
    readonly: false,
    input: Schema.Struct({
      book,
      name: Schema.NonEmptyString.annotate(cli({ positional: true })),
      parentId: nullable(Id, "Parent item category"),
      budgetCategoryId: nullable(Id, "Where its items' money goes by default"),
      before: nullable(Id, "The sibling to go before; last when left out"),
    }),
    success: ItemCategorySchema,
    error: inBook(),
    http: { method: "POST", path: "/books/:book/item-categories" },
    cli: { command: ["items", "add-category"], description: "Create an item category" },
  },
  update_item_category: {
    description: "Rename, hide or change the default budget category of an item category.",
    readonly: false,
    idempotent: true,
    input: Schema.Struct({
      book,
      id: IdField("Item category id"),
      name: optional(Schema.NonEmptyString, "Name"),
      hidden: optional(Schema.Boolean, "Hidden"),
      budgetCategoryId: nullable(Id, "Default budget category"),
    }),
    success: ItemCategorySchema,
    error: inBook(),
    http: { method: "PATCH", path: "/books/:book/item-categories/:id" },
    cli: { command: ["items", "update-category"], description: "Change an item category" },
  },
  move_item_category: {
    description:
      "Move an item category with its subtree under parentId (null: the top), before a sibling or last.",
    readonly: false,
    idempotent: true,
    input: Schema.Struct({
      book,
      id: IdField("Item category id"),
      parentId: nullable(Id, "New parent; the top when null"),
      before: nullable(Id, "The sibling to go before"),
    }),
    success: Schema.Array(ItemCategorySchema),
    error: inBook(),
    http: { method: "POST", path: "/books/:book/item-categories/:id/move" },
  },
  delete_item_category: {
    description:
      "Delete an item category. Its children move up to its parent, in its place; its products and lines take its parent (or none).",
    readonly: false,
    destructive: true,
    input: Schema.Struct({ book, id: IdField("Item category id") }),
    success: Schema.Struct({ deleted: Id }),
    error: inBook(),
    http: { method: "DELETE", path: "/books/:book/item-categories/:id" },
    cli: { command: ["items", "delete-category"], description: "Delete an item category" },
  },

  list_products: {
    description:
      "List products by name with their last price and purchase count. Filters: text in the name or an alias, an item category (with its subtree), a store they were bought at.",
    readonly: true,
    input: Schema.Struct({
      book,
      query: optional(Schema.String, "Text in the name or an alias").annotate(cli({ alias: "q" })),
      itemCategoryId: optional(Id, "Only this item category and those under it"),
      payeeId: optional(Id, "Only products bought at this store"),
      archived: optional(Schema.Boolean, "Include archived products"),
      ...Paging,
    }),
    success: Schema.Struct({ products: Schema.Array(ProductSchema), total: Schema.Int }),
    error: inBook(),
    http: { method: "GET", path: "/books/:book/products" },
    cli: { command: ["products", "list"], aliases: ["ls"], description: "List products" },
  },
  get_product: {
    description: "Read a product with its aliases and the products under it.",
    readonly: true,
    input: Schema.Struct({ book, id: IdField("Product id") }),
    success: Schema.Struct({
      ...ProductSchema.fields,
      aliases: Schema.Array(ProductAliasSchema),
      children: Schema.Array(ProductSchema),
    }),
    error: inBook(),
    http: { method: "GET", path: "/books/:book/products/:id" },
    cli: { command: ["products", "show"], description: "Show a product" },
  },
  create_product: {
    description: "Create a product: a thing bought, apart from how receipts print it.",
    readonly: false,
    input: Schema.Struct({
      book,
      name: Schema.NonEmptyString.annotate(cli({ positional: true })),
      ...ProductFields,
    }),
    success: ProductSchema,
    error: inBook(),
    http: { method: "POST", path: "/books/:book/products" },
    cli: { command: ["products", "add"], description: "Create a product" },
  },
  update_product: {
    description: "Change a product.",
    readonly: false,
    idempotent: true,
    input: Schema.Struct({
      book,
      id: IdField("Product id"),
      name: optional(Schema.NonEmptyString, "Name"),
      ...ProductFields,
      archived: optional(Schema.Boolean, "Archived products are not suggested"),
    }),
    success: ProductSchema,
    error: inBook(),
    http: { method: "PATCH", path: "/books/:book/products/:id" },
    cli: { command: ["products", "update"], description: "Change a product" },
  },
  delete_product: {
    description:
      "Delete a product. Its lines keep their text without a product, its aliases go, and products under it move up to its parent.",
    readonly: false,
    destructive: true,
    input: Schema.Struct({ book, id: IdField("Product id") }),
    success: Schema.Struct({ deleted: Id }),
    error: inBook(),
    http: { method: "DELETE", path: "/books/:book/products/:id" },
    cli: { command: ["products", "delete"], description: "Delete a product" },
  },
  merge_products: {
    description:
      "Merge products into target: their lines, aliases and child products move to it, and they are deleted.",
    readonly: false,
    destructive: true,
    input: Schema.Struct({
      book,
      target: Schema.String.annotate({ description: "The product to keep" }),
      merge: Ids("The products to merge into target"),
    }),
    success: ProductSchema,
    error: inBook(),
    http: { method: "POST", path: "/books/:book/products/merge" },
    cli: { command: ["products", "merge"], description: "Merge products" },
  },
  list_aliases: {
    description: "List product aliases: receipt text that names a product, per store or for any.",
    readonly: true,
    input: Schema.Struct({
      book,
      productId: optional(Id, "Only this product's"),
      payeeId: optional(Id, "Only this store's (and those for any store)"),
      rejected: optional(Schema.Boolean, "Only rejected ones (true) or only accepted ones (false)"),
    }),
    success: Schema.Array(ProductAliasSchema),
    error: inBook(),
    http: { method: "GET", path: "/books/:book/product-aliases" },
    cli: { command: ["products", "aliases"], description: "List product aliases" },
  },
  create_alias: {
    description:
      "Say that receipt text (and code) at a store, or any store, names a product. Lines with it get the product from now on.",
    readonly: false,
    idempotent: true,
    input: Schema.Struct({
      book,
      productId: Id,
      text: Schema.String.annotate({ description: "As printed" }),
      payeeId: nullable(Id, "The store; any store when null"),
      code: nullable(Schema.String, "Article code as printed"),
      packSize: nullable(Schema.Number, "Product units one printed item holds"),
    }),
    success: ProductAliasSchema,
    error: inBook(),
    http: { method: "POST", path: "/books/:book/product-aliases" },
    cli: { command: ["products", "alias"], description: "Add a product alias" },
  },
  delete_alias: {
    description: "Delete a product alias.",
    readonly: false,
    destructive: true,
    input: Schema.Struct({ book, id: IdField("Alias id") }),
    success: Schema.Struct({ deleted: Id }),
    error: inBook(),
    http: { method: "DELETE", path: "/books/:book/product-aliases/:id" },
    cli: { command: ["products", "delete-alias"], description: "Delete a product alias" },
  },
  reject_alias: {
    description:
      "Remember that receipt text at a store (or any) is not a product, so it is never suggested or filled in for that text again. Turns an existing alias for that text and product into a rejected one.",
    readonly: false,
    idempotent: true,
    input: Schema.Struct({
      book,
      productId: Id,
      text: Schema.String.annotate({ description: "As printed" }),
      payeeId: nullable(Id, "The store; any store when null"),
      code: nullable(Schema.String, "Article code as printed"),
    }),
    success: ProductAliasSchema,
    error: inBook(),
    http: { method: "POST", path: "/books/:book/product-aliases/reject" },
  },
  assign_line_product: {
    description:
      "Set (or clear) a receipt line's product. remember makes an alias for the receipt's store and the line's text so later lines get it; applyToSimilar also sets it on other lines without a product with the same store and text.",
    readonly: false,
    input: Schema.Struct({
      book,
      line: Schema.String.annotate({ description: "Line id", ...cli({ positional: true }) }),
      productId: Schema.NullOr(Id).annotate({ description: "Product id; null clears it" }),
      remember: optional(Schema.Boolean, "Make a store alias for the line's text"),
      applyToSimilar: optional(
        Schema.Boolean,
        "Also set it on other unassigned lines with the same store and text",
      ),
    }),
    success: Schema.Struct({
      receipt: ReceiptSchema,
      alias: Schema.NullOr(ProductAliasSchema),
      updatedLines: Schema.Array(Id).annotate({ description: "Other lines that got the product." }),
    }),
    error: inBook(),
    http: { method: "POST", path: "/books/:book/receipt-lines/:line/product" },
    cli: { command: ["receipts", "assign"], description: "Set a receipt line's product" },
  },
  suggest_products: {
    description:
      "Products that receipt text may name, best first: an exact alias (store, then any store, or the code), then names and alias texts sharing words with it. Rejected aliases are never suggested. Suggestions are never assigned by themselves.",
    readonly: true,
    input: Schema.Struct({
      book,
      text: Schema.String.annotate({ description: "As printed", ...cli({ positional: true }) }),
      payeeId: optional(Id, "The store"),
      code: optional(Schema.String, "Article code"),
      limit: optional(Schema.Int, "At most this many; 5 by default"),
    }),
    success: Schema.Array(ProductSuggestionSchema),
    error: inBook(),
    http: { method: "GET", path: "/books/:book/products/suggest" },
    cli: { command: ["products", "suggest"], description: "Suggest products for receipt text" },
  },
  list_unassigned_lines: {
    description:
      "Receipt lines without a product, newest first, each with its receipt's day and store and product suggestions: the list an agent works through with assign_line_product.",
    readonly: true,
    input: Schema.Struct({
      book,
      payeeId: optional(Id, "Only this store's"),
      named: optional(
        Schema.Boolean,
        "Only those whose text or code is exactly an active product's name or alias at their store",
      ),
      ...Paging,
    }),
    success: Schema.Struct({
      lines: Schema.Array(
        Schema.Struct({
          ...ReceiptLineSchema.fields,
          date: Day,
          payeeId: Schema.NullOr(Id),
          payee: Schema.NullOr(Schema.String),
          suggestions: Schema.Array(ProductSuggestionSchema),
        }),
      ),
      total: Schema.Int,
    }),
    error: inBook(),
    http: { method: "GET", path: "/books/:book/receipt-lines/unassigned" },
    cli: { command: ["products", "unassigned"], description: "Receipt lines without a product" },
  },

  product_price_history: {
    description:
      "Every purchase of a product, oldest first, with its price per one of the product's unit (pricePerBase: grams and litres converted, pieces times the product's size). includeChildren adds the products under it.",
    readonly: true,
    input: Schema.Struct({
      book,
      id: IdField("Product id"),
      includeChildren: optional(Schema.Boolean, "Add the purchases of products under it"),
      ...Range,
    }),
    success: Schema.Struct({ unit: ReceiptUnitSchema, points: Schema.Array(PricePointSchema) }),
    error: inBook(),
    http: { method: "GET", path: "/books/:book/products/:id/prices" },
    cli: { command: ["products", "prices"], description: "A product's price history" },
  },
  price_changes: {
    description:
      "Products whose latest price in the range (per their unit) differs from the purchase before it, or from their average before the range, by at least minChangePct; biggest change first.",
    readonly: true,
    input: Schema.Struct({
      book,
      ...Range,
      minChangePct: optional(Schema.Number, "Smallest change in percent; 1 by default"),
      compareTo: optional(
        Schema.Literals(["previous", "average"]),
        "previous (default) or average",
      ),
    }),
    success: Schema.Array(
      Schema.Struct({
        productId: Id,
        product: Schema.String,
        unit: ReceiptUnitSchema,
        latest: PricePointSchema,
        before: Schema.Number.annotate({
          description: "The previous price or the average it is compared with, per unit.",
        }),
        changePct: Schema.Number,
      }),
    ),
    error: inBook(),
    http: { method: "GET", path: "/books/:book/products/price-changes" },
    cli: { command: ["products", "price-changes"], description: "Products whose price changed" },
  },
  cheapest_stores: {
    description:
      "Where a product (with the products under it) costs least: per store, the latest and average price per the product's unit, cheapest latest first.",
    readonly: true,
    input: Schema.Struct({ book, id: IdField("Product id") }),
    success: Schema.Array(
      Schema.Struct({
        payeeId: Schema.NullOr(Id),
        payee: Schema.NullOr(Schema.String),
        latest: Schema.Number,
        latestDate: Day,
        average: Schema.Number,
        purchases: Schema.Int,
      }),
    ),
    error: inBook(),
    http: { method: "GET", path: "/books/:book/products/:id/stores" },
    cli: { command: ["products", "stores"], description: "Where a product is cheapest" },
  },
  item_spending: {
    description:
      "Money spent on items in a range, grouped by item category, product or store. With allocate (the default) each receipt's tax and adjustments are spread over its lines (largest remainder) so the groups add up to what was paid; without it, line totals only.",
    readonly: true,
    input: Schema.Struct({
      book,
      ...Range,
      groupBy: Schema.Literals(["item_category", "product", "store"]),
      allocate: optional(Schema.Boolean, "Spread adjustments over lines (default true)"),
      payeeId: optional(Id, "Only this store"),
      itemCategoryId: optional(Id, "Only this item category and those under it"),
    }),
    success: Schema.Struct({
      groups: Schema.Array(
        Schema.Struct({
          id: Schema.NullOr(Id),
          name: Schema.String,
          amount: Amount,
          lines: Schema.Int,
        }),
      ),
      total: Amount,
    }),
    error: inBook(),
    http: { method: "GET", path: "/books/:book/receipts/spending" },
    cli: {
      command: ["items", "spending"],
      description: "Spending by item category, product or store",
    },
  },
  product_activity: {
    description:
      "What is bought and what it costs: every product's spending, purchases, recent prices per its unit and how its latest price moved in a range, against the same days before. Also twelve months of totals, the largest price movers, spending by item category and what needs attention across the book. A product's own figures never count the products under it; its rollup does. Leave out since for all time.",
    readonly: true,
    input: Schema.Struct({
      book,
      since: optional(Day, "First day of the range"),
      compareTo: optional(
        Schema.Literals(["previous", "average"]),
        "What a latest price is held against: its average in the same days before the range (default) or the purchase before it",
      ),
    }),
    success: ProductOverviewSchema,
    error: inBook(),
    http: { method: "GET", path: "/books/:book/products/activity" },
    cli: {
      command: ["products", "activity"],
      description: "Show what is bought and what it costs",
    },
  },
  product_summary: {
    description:
      "One product with the products under it, over all time: what was spent, how often and how much was bought, twelve months of that, and each kind's part.",
    readonly: true,
    input: Schema.Struct({ book, id: IdField("Product id") }),
    success: ProductSummarySchema,
    error: inBook(),
    http: { method: "GET", path: "/books/:book/products/:id/summary" },
    cli: { command: ["products", "summary"], description: "Show what a product has cost" },
  },
} satisfies Record<string, Operation>;
