export const CURRENCY = "EUR";

export const SALARY = { payee: "Employer", category: "Salary", amount: 312_000, day: 1 };

export const FREELANCE = { payee: "Design Client", category: "Freelance", usual: 30_000, day: 11 };

export const SAVED_EACH_MONTH = { amount: 28_000, day: 3 };

export const CARD_PAID_ON = 6;

export const OPENING = { checking: 184_260, savings: 360_000 };

export const LEFT_TO_BUDGET = 6240;

export const SPARE_MONEY = "Emergency Fund";

export const LAPTOP = { category: "New Laptop", price: 180_000, monthsAhead: 3 };

interface Planned {
  readonly name: string;
  readonly budget: number;
  readonly within?: string;
}

interface PlannedGroup {
  readonly name: string;
  readonly categories: readonly Planned[];
}

export const INCOME = { name: "Income", categories: [SALARY.category, FREELANCE.category] };

export const PLAN: readonly PlannedGroup[] = [
  {
    name: "Fixed Expenses",
    categories: [
      { name: "Rent", budget: 124_000 },
      { name: "Phone & Internet", budget: 5500 },
      { name: "Gas & Electricity", budget: 9500 },
      { name: "Transport", budget: 7000 },
    ],
  },
  {
    name: "Everyday",
    categories: [
      { name: "Groceries", budget: 41_000 },
      { name: "Dining", budget: 0 },
      { name: "Restaurants", budget: 14_000, within: "Dining" },
      { name: "Takeout", budget: 6000, within: "Dining" },
      { name: "Household", budget: 7000 },
      { name: "Shopping", budget: 12_000 },
    ],
  },
  {
    name: "Health",
    categories: [
      { name: "Fitness", budget: 3990 },
      { name: "Pharmacy", budget: 2500 },
    ],
  },
  {
    name: "Periodic",
    categories: [
      { name: "Subscriptions", budget: 4500 },
      { name: "Gifts", budget: 5000 },
      { name: "Travel", budget: 18_000 },
    ],
  },
  {
    name: "Savings Goals",
    categories: [
      { name: LAPTOP.category, budget: 12_000 },
      { name: SPARE_MONEY, budget: 0 },
    ],
  },
];

type Wallet = "checking" | "card";

interface Bill {
  readonly name: string;
  readonly payee: string;
  readonly category: string;
  readonly amount: number;
  readonly day: number;
  readonly wallet: Wallet;
}

export const BILLS: readonly Bill[] = [
  {
    name: "Rent",
    payee: "Landlord",
    category: "Rent",
    amount: 124_000,
    day: 2,
    wallet: "checking",
  },
  {
    name: "Music",
    payee: "Music Streaming",
    category: "Subscriptions",
    amount: 1399,
    day: 4,
    wallet: "card",
  },
  {
    name: "Climbing gym",
    payee: "Climbing Gym",
    category: "Fitness",
    amount: 3990,
    day: 5,
    wallet: "checking",
  },
  {
    name: "Mobile plan",
    payee: "Mobile Plan",
    category: "Phone & Internet",
    amount: 1990,
    day: 9,
    wallet: "checking",
  },
  {
    name: "Film club",
    payee: "Film Club",
    category: "Subscriptions",
    amount: 1499,
    day: 13,
    wallet: "card",
  },
  {
    name: "Cloud storage",
    payee: "Cloud Storage",
    category: "Subscriptions",
    amount: 999,
    day: 18,
    wallet: "card",
  },
  {
    name: "Internet",
    payee: "Fibernet",
    category: "Phone & Internet",
    amount: 3490,
    day: 21,
    wallet: "checking",
  },
  {
    name: "Electricity",
    payee: "City Energy",
    category: "Gas & Electricity",
    amount: 9380,
    day: 26,
    wallet: "checking",
  },
];

interface Habit {
  readonly category: string;
  readonly usual: number;
  readonly times: number;
  readonly varies: number;
  readonly payees: readonly string[];
  readonly wallet: Wallet;
}

export const HABITS: readonly Habit[] = [
  {
    category: "Groceries",
    usual: 38_500,
    times: 8,
    varies: 0.1,
    payees: ["Corner Market", "Farm Shop", "Bakery Nord"],
    wallet: "checking",
  },
  {
    category: "Restaurants",
    usual: 13_200,
    times: 4,
    varies: 0.3,
    payees: ["Noodle Bar", "Trattoria Sole", "Cafe Linde"],
    wallet: "card",
  },
  {
    category: "Takeout",
    usual: 5600,
    times: 3,
    varies: 0.3,
    payees: ["Curry Corner", "Pizza Lane"],
    wallet: "checking",
  },
  {
    category: "Transport",
    usual: 6290,
    times: 3,
    varies: 0.15,
    payees: ["City Transit", "Bike Repair"],
    wallet: "checking",
  },
  {
    category: "Household",
    usual: 6100,
    times: 2,
    varies: 0.35,
    payees: ["Hardware Store", "Home Goods"],
    wallet: "checking",
  },
  {
    category: "Shopping",
    usual: 11_200,
    times: 3,
    varies: 0.45,
    payees: ["Book Shop", "Outdoor Store", "Shoe Shop"],
    wallet: "card",
  },
  {
    category: "Pharmacy",
    usual: 1950,
    times: 1,
    varies: 0.5,
    payees: ["Pharmacy"],
    wallet: "checking",
  },
  {
    category: "Gifts",
    usual: 4200,
    times: 1,
    varies: 0.6,
    payees: ["Gift Shop"],
    wallet: "card",
  },
];

interface Trip {
  readonly monthsAgo: number;
  readonly day: number;
  readonly payee: string;
  readonly amount: number;
}

export const TRIPS: readonly Trip[] = [
  { monthsAgo: 5, day: 8, payee: "Rail Tickets", amount: 18_600 },
  { monthsAgo: 5, day: 18, payee: "Seaside Guesthouse", amount: 54_200 },
  { monthsAgo: 1, day: 14, payee: "Rail Tickets", amount: 14_280 },
  { monthsAgo: 1, day: 15, payee: "Old Town Hotel", amount: 21_650 },
];

interface Unsorted {
  readonly daysAgo: number;
  readonly payee: string;
  readonly amount: number;
  readonly wallet: Wallet;
}

export const UNSORTED: readonly Unsorted[] = [
  { daysAgo: 1, payee: "Parcel Service", amount: 2340, wallet: "checking" },
  { daysAgo: 0, payee: "Kiosk Park", amount: 1890, wallet: "checking" },
  { daysAgo: 0, payee: "Online Marketplace", amount: 4650, wallet: "card" },
];

export type { Wallet };
