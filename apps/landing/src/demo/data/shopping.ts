import type { Input } from "@reeve/contract/operations";

type Unit = NonNullable<Input<"create_product">["unit"]>;

interface Item {
  readonly name: string;
  readonly printed: string;
  readonly kind: string;
  readonly price: number;
  readonly unit: Unit;
}

export const STORE = "Green Grocer";

export const KINDS = {
  Food: "Groceries",
  "Coffee & Drinks": "Groceries",
  "Household Goods": "Household",
} as const;

export const ITEMS = {
  milk: { name: "Oat milk", printed: "OAT MILK 1L", kind: "Food", price: 189, unit: "piece" },
  bread: { name: "Rye bread", printed: "RYE BREAD 750G", kind: "Food", price: 349, unit: "piece" },
  apples: { name: "Apples", printed: "APPLES BRAEBURN", kind: "Food", price: 299, unit: "kg" },
  cheese: { name: "Gouda", printed: "GOUDA AGED", kind: "Food", price: 1690, unit: "kg" },
  pasta: { name: "Pasta", printed: "PASTA FUSILLI", kind: "Food", price: 129, unit: "piece" },
  oil: { name: "Olive oil", printed: "OLIVE OIL EV 0.75", kind: "Food", price: 949, unit: "piece" },
  coffee: {
    name: "Coffee beans",
    printed: "COFFEE BEANS 500G",
    kind: "Coffee & Drinks",
    price: 899,
    unit: "piece",
  },
  soap: {
    name: "Dish soap",
    printed: "DISH SOAP",
    kind: "Household Goods",
    price: 225,
    unit: "piece",
  },
  paper: {
    name: "Kitchen paper",
    printed: "KITCHEN PAPER 4X",
    kind: "Household Goods",
    price: 329,
    unit: "piece",
  },
} as const satisfies Record<string, Item>;

export type ItemName = keyof typeof ITEMS;

interface Visit {
  readonly daysAgo: number;
  readonly prices: number;
  readonly split: boolean;
  readonly bought: readonly (readonly [ItemName, number])[];
}

export const VISITS: readonly Visit[] = [
  {
    daysAgo: 131,
    prices: 0.92,
    split: true,
    bought: [
      ["milk", 2],
      ["bread", 1],
      ["coffee", 1],
      ["paper", 1],
    ],
  },
  {
    daysAgo: 96,
    prices: 0.94,
    split: true,
    bought: [
      ["milk", 3],
      ["apples", 1.24],
      ["cheese", 0.32],
      ["pasta", 2],
    ],
  },
  {
    daysAgo: 61,
    prices: 0.96,
    split: true,
    bought: [
      ["coffee", 2],
      ["bread", 1],
      ["oil", 1],
      ["soap", 1],
    ],
  },
  {
    daysAgo: 33,
    prices: 0.99,
    split: true,
    bought: [
      ["milk", 2],
      ["apples", 1.56],
      ["pasta", 3],
      ["coffee", 1],
    ],
  },
  {
    daysAgo: 12,
    prices: 1,
    split: true,
    bought: [
      ["bread", 2],
      ["cheese", 0.41],
      ["milk", 2],
      ["paper", 1],
    ],
  },
  {
    daysAgo: 2,
    prices: 1.03,
    split: false,
    bought: [
      ["milk", 2],
      ["coffee", 1],
      ["apples", 1.12],
      ["bread", 1],
      ["soap", 1],
    ],
  },
];
