import { Schema } from "effect";
import { Amount, Day, Id } from "../domain.ts";
import { BookField, IdField, cli, inBook } from "../operation.ts";
import type { Operation } from "../operation.ts";
import {
  Ids,
  Paging,
  Range,
  ReceiptUnit,
  nullable,
  optional,
  optionalList,
} from "./purchase-fields.ts";
import { Receipt, ReceiptLine } from "./receipts.ts";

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
  unit: Schema.NullOr(ReceiptUnit),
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
  unit: ReceiptUnit,
  size: Schema.NullOr(Schema.Number),
  sizeUnit: Schema.NullOr(ReceiptUnit),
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
  product: Schema.String.annotate({ description: "The product itself, or the kind bought." }),
  date: Day,
  payeeId: Schema.NullOr(Id),
  payee: Schema.NullOr(Schema.String),
  quantity: Schema.Number,
  unit: Schema.NullOr(ReceiptUnit),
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
  unit: ReceiptUnit,
  size: Schema.NullOr(Schema.Number),
  sizeUnit: Schema.NullOr(ReceiptUnit),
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
      "Its own latest price up to the end of the range against compareTo at the same store; null when it moved less than 1%, was not bought in the range, or was not bought at that store before.",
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
  rejectedAliases: Schema.Int.annotate({
    description: "How many receipt texts are remembered as not being it.",
  }),
}).annotate({
  description: "A product in a range: its own lines, and with the products under it in `rollup`.",
});

export type ProductActivity = typeof ProductActivitySchema.Type;

export { ProductActivitySchema as ProductActivity };

const ProductMoverSchema = Schema.Struct({
  id: Id,
  name: Schema.String,
  unit: ReceiptUnit,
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
  spent: Amount,
  purchases: Schema.Int,
  firstBought: Schema.NullOr(Day),
  lastBought: Schema.NullOr(Day),
  intervalDays: Schema.NullOr(Schema.Number).annotate({
    description: "Average days between days bought; null with fewer than three such days.",
  }),
  quantity: Schema.Number.annotate({
    description:
      "How much was bought, in the product's unit, over lines that can be measured in it.",
  }),
  unmeasured: Schema.Int.annotate({ description: "Lines that cannot be measured in that unit." }),
  months: Schema.Array(
    Schema.Struct({
      month: Schema.String,
      spent: Amount,
      purchases: Schema.Int,
      quantity: Schema.Number,
    }),
  ).annotate({ description: "Twelve months up to this one." }),
}).annotate({ description: "The product with those under it, over all time." });

export type ProductSummary = typeof ProductSummarySchema.Type;

export { ProductSummarySchema as ProductSummary };

const ProductKindSchema = Schema.Struct({
  ...ProductSchema.fields,
  spent: Amount.annotate({ description: "With those under it, ever. In minor units." }),
  purchases: Schema.Int.annotate({ description: "Lines, with those under it, ever." }),
  lastBought: Schema.NullOr(Day),
});

export type ProductKind = typeof ProductKindSchema.Type;

export { ProductKindSchema as ProductKind };

const ProductStoreSchema = Schema.Struct({
  payeeId: Schema.NullOr(Id),
  payee: Schema.NullOr(Schema.String),
  latest: Schema.Number.annotate({ description: "Minor units per one of the product's unit." }),
  latestDate: Day,
  average: Schema.Number,
  purchases: Schema.Int,
});

export type ProductStore = typeof ProductStoreSchema.Type;

export { ProductStoreSchema as ProductStore };

const ProductDetailSchema = Schema.Struct({
  ...ProductSchema.fields,
  aliases: Schema.Array(ProductAliasSchema),
  kinds: Schema.Array(ProductKindSchema).annotate({
    description: "The products directly under it, by name.",
  }),
  summary: ProductSummarySchema,
  stores: Schema.Array(ProductStoreSchema).annotate({
    description: "Where it or a kind of it was bought for a known price, cheapest latest first.",
  }),
  history: Schema.Array(PricePointSchema).annotate({
    description: "The latest purchases of it and its kinds within from and to, oldest first.",
  }),
});

export type ProductDetail = typeof ProductDetailSchema.Type;

export { ProductDetailSchema as ProductDetail };

const ProductAliasInputSchema = Schema.Struct({
  text: Schema.String.annotate({ description: "As printed" }),
  payeeId: nullable(Id, "The store; any store when null or left out"),
  code: nullable(Schema.String, "Article code as printed"),
  packSize: nullable(Schema.Number, "Product units one printed item holds"),
  rejected: optional(
    Schema.Boolean,
    "True says the text is not this product: it is never suggested or filled in for it",
  ),
});

export type ProductAliasInput = typeof ProductAliasInputSchema.Type;

export { ProductAliasInputSchema as ProductAliasInput };

const ProductFields = {
  parentId: nullable(Id, "A more generic product it is a kind of"),
  itemCategoryId: nullable(Id, "Item category id"),
  unit: optional(ReceiptUnit, "What its prices are normalised to (piece by default)"),
  size: nullable(Schema.Number, "What one piece holds, in sizeUnit (1 for a 1 l bottle)"),
  sizeUnit: nullable(ReceiptUnit, "The unit of size"),
  notes: nullable(Schema.String, "Notes"),
};

const book = BookField;

export const products = {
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
    description:
      "Everything about one product: its aliases, the products under it, what it cost and how often it was bought over all time and by month, where it is cheapest, and its latest purchases with their price per one of its unit (pricePerBase: grams and litres converted, pieces times the product's size). Figures take in the products under it, and each purchase names the product bought. from, to and limit narrow only the history, which grows with every purchase.",
    readonly: true,
    input: Schema.Struct({
      book,
      id: IdField("Product id"),
      ...Range,
      limit: optional(Schema.Int, "At most this many of the latest purchases; 100 by default"),
    }),
    success: ProductDetailSchema,
    error: inBook(),
    http: { method: "GET", path: "/books/:book/products/:id" },
    cli: { command: ["products", "show"], description: "Show a product, its prices and stores" },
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
    description:
      "Change a product and its aliases, in one write. An alias is receipt text, and a code if given, that names the product at one store or any: lines with it get the product from now on. An entry for the same store, text and code as an alias it has changes that one, so rejected turns it into text that is never this product.",
    readonly: false,
    idempotent: true,
    input: Schema.Struct({
      book,
      id: IdField("Product id"),
      name: optional(Schema.NonEmptyString, "Name"),
      ...ProductFields,
      archived: optional(Schema.Boolean, "Archived products are not suggested"),
      aliases: optionalList(ProductAliasInputSchema, "Aliases to add or change"),
      removeAliases: optional(Ids("Ids of aliases to delete"), "Ids of aliases to delete"),
    }),
    success: Schema.Struct({
      ...ProductSchema.fields,
      aliases: Schema.Array(ProductAliasSchema),
    }),
    error: inBook(),
    http: { method: "PATCH", path: "/books/:book/products/:id" },
    cli: { command: ["products", "update"], description: "Change a product" },
  },
  update_products: {
    description: "Change several products at once: each field given is set on every one.",
    readonly: false,
    idempotent: true,
    input: Schema.Struct({
      book,
      ids: Ids("Product ids"),
      itemCategoryId: ProductFields.itemCategoryId,
      parentId: ProductFields.parentId,
      archived: optional(Schema.Boolean, "Archived products are not suggested"),
    }),
    success: Schema.Array(ProductSchema),
    error: inBook(),
    http: { method: "POST", path: "/books/:book/products/bulk-update" },
    cli: { command: ["products", "update-many"], description: "Change several products" },
  },
  delete_products: {
    description:
      "Delete products. Their lines keep their text without a product, their aliases go, and products under one move up to its parent.",
    readonly: false,
    destructive: true,
    input: Schema.Struct({ book, ids: Ids("Product ids") }),
    success: Schema.Struct({ deleted: Schema.Array(Id) }),
    error: inBook(),
    http: { method: "POST", path: "/books/:book/products/delete" },
    cli: { command: ["products", "delete"], description: "Delete products" },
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
  assign_line_product: {
    description:
      "Set (or clear) a receipt line's product. remember makes an alias for the receipt's store and the line's text so later lines get it; applyToSimilar also sets it on other lines without a product with the same store and text. notProductId remembers that the line's text is not that product at the receipt's store, so it is never suggested or filled in for it again, and takes it off this line if it is there. Without productId and notProductId, remember and applyToSimilar use the product the line has.",
    readonly: false,
    input: Schema.Struct({
      book,
      line: Schema.String.annotate({ description: "Line id", ...cli({ positional: true }) }),
      productId: nullable(Id, "Product id; null clears it, left out it stays"),
      remember: optional(Schema.Boolean, "Make a store alias for the line's text"),
      applyToSimilar: optional(
        Schema.Boolean,
        "Also set it on other unassigned lines with the same store and text",
      ),
      notProductId: optional(Id, "A product the line's text is not"),
    }),
    success: Schema.Struct({
      receipt: Receipt,
      aliases: Schema.Array(ProductAliasSchema).annotate({
        description: "What was remembered of the line's text.",
      }),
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
          ...ReceiptLine.fields,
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
      "What is bought and what it costs: every product's spending, purchases, recent prices per its unit and how its latest price moved in a range, against the same days before. Also twelve months of totals, the largest price movers, spending by item category and what needs attention across the book. A product's own figures never count the products under it; its rollup does.",
    readonly: true,
    input: Schema.Struct({
      book,
      since: optional(Day, "First day of the range; all time when left out"),
      until: optional(Day, "Last day of the range; open-ended when left out"),
      compareTo: optional(
        Schema.Literals(["previous", "average"]),
        "What a latest price is held against, at the same store: its average in the same days before the range (default) or the purchase before it",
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
} satisfies Record<string, Operation>;
