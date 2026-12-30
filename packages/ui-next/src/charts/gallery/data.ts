const wave = (index: number, seed: number) =>
  Math.sin(index * 0.9 + seed) * 0.6 + Math.sin(index * 2.3 + seed * 3) * 0.4;

const amounts = (count: number, base: number, swing: number, seed: number) =>
  Array.from({ length: count }, (_, index) => Math.round(base + wave(index, seed) * swing));

const two = (value: number) => String(value).padStart(2, "0");

export const monthsFrom = (year: number, count: number) =>
  Array.from(
    { length: count },
    (_, index) => `${year + Math.floor(index / 12)}-${two((index % 12) + 1)}`,
  );

const DAYS = 28;

export const daysFrom = (year: number, count: number) =>
  Array.from({ length: count }, (_, index) => {
    const month = Math.floor(index / DAYS);

    return `${year + Math.floor(month / 12)}-${two((month % 12) + 1)}-${two((index % DAYS) + 1)}`;
  });

export const MONTHS = monthsFrom(2025, 14);

export const NET_WORTH = amounts(14, 0, 900_000, 1).map(
  (value, index) => 4_200_000 + index * 310_000 + value,
);

export const ACCOUNTS = [
  { id: "a1", name: "Checking", balances: amounts(14, 640_000, 210_000, 2) },
  { id: "a2", name: "Savings", balances: amounts(14, 2_400_000, 300_000, 3) },
  { id: "a3", name: "Brokerage", balances: amounts(14, 1_700_000, 600_000, 4) },
  { id: "a4", name: "Credit card", balances: amounts(14, -260_000, 120_000, 5) },
];

export const LONG_DAYS = daysFrom(2006, 12 * 20 * DAYS);

export const LONG_BALANCE = LONG_DAYS.map((_, index) =>
  Math.round(900_000 + index * 420 + wave(index / 40, 6) * 700_000 + wave(index, 7) * 90_000),
);

export const FORTY_MONTHS = monthsFrom(2022, 40);

export const INCOME = amounts(14, 520_000, 90_000, 8);

export const EXPENSES = amounts(14, -430_000, 160_000, 9);

export const BALANCE = INCOME.map(
  (_, index) =>
    -300_000 +
    [...INCOME.slice(0, index + 1), ...EXPENSES.slice(0, index + 1)].reduce(
      (total, value) => total + value,
      0,
    ),
);

export const BUDGETED = amounts(14, 410_000, 60_000, 10);

export const SPENT = amounts(14, -390_000, 130_000, 11);

export const ADJUSTED = amounts(14, 30_000, 30_000, 12);

export const AGES = amounts(14, 27, 14, 13);

export const GROUPS = [
  { id: "g1", name: "Groceries", total: 612_300, months: amounts(14, 43_000, 12_000, 14) },
  { id: "g2", name: "Rent & utilities", total: 1_540_000, months: amounts(14, 110_000, 3000, 15) },
  { id: "g3", name: "Travel", total: 384_050, months: amounts(14, 27_000, 26_000, 16) },
  { id: "g4", name: "Eating out", total: 291_400, months: amounts(14, 20_000, 9000, 17) },
  { id: "g5", name: "Subscriptions", total: 96_700, months: amounts(14, 6900, 900, 18) },
];

export const SPENDING_DAYS = Array.from({ length: 31 }, (_, index) => index + 1);

export const SPENDING_NOW = SPENDING_DAYS.map((day) =>
  day > 19 ? null : Math.round(day * 14_000 + wave(day, 19) * 9000 + 30_000),
);

export const SPENDING_BEFORE = SPENDING_DAYS.map((day) =>
  Math.round(day * 12_500 + wave(day, 20) * 12_000 + 24_000),
);

export const FORECAST_DAYS = daysFrom(2031, 84);

export const FORECAST = FORECAST_DAYS.map((_, index) =>
  Math.round(620_000 - index * 11_000 + (index % 28 < 3 ? 190_000 : 0) + wave(index, 21) * 30_000),
);

export const FORECAST_OTHER = FORECAST_DAYS.map((_, index) =>
  Math.round(410_000 + index * 2100 + wave(index, 22) * 60_000),
);

export const CROSSOVER_MONTHS = monthsFrom(2025, 48);

export const CROSSOVER_INCOME = CROSSOVER_MONTHS.map((_, index) =>
  Math.round(80_000 * 1.035 ** index),
);

export const CROSSOVER_EXPENSES = CROSSOVER_MONTHS.map((_, index) =>
  Math.round(240_000 + wave(Math.min(index, 13), 23) * 30_000),
);

export const LAST_ACTUAL = 13;

export const CROSSOVER_AT = 33;

export const PLAN_YEARS = Array.from({ length: 31 }, (_, index) => index);

export const START_AGE = 60;

export const bandAt = (year: number, spread: number) =>
  Math.max(0, Math.round((52_000_000 + year * 900_000) * (1 + spread * Math.sqrt(year / 6))));

export const DEPLETIONS = PLAN_YEARS.slice(1).map((year) =>
  year < 12 ? 0 : Math.round(24 + wave(year, 24) * 20),
);

export const PLAN_FLOWS = [
  {
    key: "pot0",
    label: "Pension pot",
    color: 0,
    values: PLAN_YEARS.map((year) => (year > 24 ? 0 : 2_100_000 - year * 40_000)),
  },
  {
    key: "income0",
    label: "State pension",
    color: 1,
    values: PLAN_YEARS.map((year) => (year < 7 ? 0 : 1_150_000)),
  },
];

export const PLAN_SPENDING = PLAN_YEARS.map((year) => -(1_900_000 + year * 30_000));

export const PLAN_POTS = [
  {
    key: "pot0",
    label: "Pension pot",
    values: PLAN_YEARS.map((year) => Math.max(0, 40_000_000 - year * 1_650_000)),
  },
  {
    key: "pot1",
    label: "Savings",
    values: PLAN_YEARS.map((year) =>
      Math.max(0, 12_000_000 + Math.round(wave(year, 25) * 2_000_000)),
    ),
  },
];

export const FLOW_NODES = [
  { key: "a1", name: "Salary", tone: "primary" },
  { key: "a2", name: "Side work", tone: "primary" },
  { key: "b1", name: "Available", tone: "positive" },
  { key: "c1", name: "Usual expenses", tone: "neutral" },
  { key: "c2", name: "Savings", tone: "neutral" },
  { key: "d1", name: "Rent", tone: "series" },
  { key: "d2", name: "Groceries", tone: "series" },
  { key: "d3", name: "Other", tone: "series" },
  { key: "d4", name: "Overspent", tone: "negative" },
  { key: "d5", name: "To budget", tone: "positive" },
] as const;

export const FLOW_LINKS = [
  { source: 0, target: 2, value: 480_000, from: 0 },
  { source: 1, target: 2, value: 90_000, from: 1 },
  { source: 2, target: 3, value: 390_000, from: 3 },
  { source: 2, target: 4, value: 120_000, from: 4 },
  { source: 3, target: 5, value: 210_000, from: 5 },
  { source: 3, target: 6, value: 110_000, from: 6 },
  { source: 3, target: 7, value: 58_000, from: 7 },
  { source: 3, target: 8, value: 12_000, from: 8 },
  { source: 2, target: 9, value: 60_000, from: 9 },
] as const;

export const FOLDED = [
  { name: "Gifts", value: 30_000 },
  { name: "Haircuts", value: 28_000 },
];

export const PRODUCTS = [
  { key: "p1", label: "Whole milk", value: 41_200 },
  { key: "p2", label: "Sourdough bread from the bakery round the corner", value: 38_900 },
  { key: "p3", label: "Coffee beans", value: 31_400 },
  { key: "p4", label: "Olive oil", value: 18_250 },
  { key: "p5", label: "Apples", value: 9100 },
];

export const PRICE_DAYS = daysFrom(2025, 150).filter((_, index) => index % 11 === 0);

export const PRICES = [
  {
    key: "s1",
    name: "Corner shop",
    values: PRICE_DAYS.map((_, index) =>
      index % 3 === 1 ? null : Math.round(229 + wave(index, 26) * 18),
    ),
  },
  {
    key: "s2",
    name: "Market hall",
    values: PRICE_DAYS.map((_, index) =>
      index % 3 === 0 ? null : Math.round(198 + wave(index, 27) * 14),
    ),
  },
];

export const BEST_PRICE = 181;

export const SPARK = [120, 124, 119, 131, 140, 133];

export const CHARGES = [-1299, -1299, -1499, -1499, -1599];

export const STORES = [
  { key: "r1", label: "Corner shop", value: 84_200, previous: 61_000 },
  { key: "r2", label: "Market hall", value: 52_900, previous: 70_400 },
  { key: "r3", label: "A shop with a very long name", value: 13_050, previous: 0 },
];

export const STEPS = [
  { arriving: 42, passing: 38 },
  { arriving: 38, passing: 30 },
  { arriving: 30, passing: 30 },
  { arriving: 30, passing: 19 },
  { arriving: 19, passing: 19 },
];

const calendarDate = (index: number) => {
  if (index < 3) {
    return `2026-06-${two(28 + index)}`;
  }

  return index < 34 ? `2026-07-${two(index - 2)}` : "2026-08-01";
};

export const CALENDAR = Array.from({ length: 35 }, (_, index) => ({
  date: calendarDate(index),
  inMonth: index >= 3 && index < 34,
  income: index % 14 === 3 ? 260_000 : 0,
  expense: Math.max(0, Math.round(wave(index, 28) * 60_000)),
}));
