import { Schema } from "effect";

export const APP_PAGES = {
  home: "/",
  reports: "/reports",
  budget: "/budget",
  transactions: "/accounts/all",
  payees: "/payees",
  rules: "/rules",
  schedules: "/schedules",
  general: "/settings/general",
  books: "/settings/books",
  banks: "/settings/banks",
  appearance: "/settings/appearance",
  agents: "/settings/agents",
} as const;

const AppPageSchema = Schema.Literals([
  "home",
  "reports",
  "budget",
  "transactions",
  "payees",
  "rules",
  "schedules",
  "general",
  "books",
  "banks",
  "appearance",
  "agents",
]);

const ShortcutSchema = Schema.Literals([
  "launcher",
  "back",
  "forward",
  "sidebar",
  "shortcuts",
  "undo",
  "redo",
  "previousMonth",
  "nextMonth",
  "thisMonth",
  "addTransaction",
  "clearSelection",
]);

const Titled = Schema.Struct({ title: Schema.NonEmptyString });

const Plain = Schema.Struct({});

export const BLOCK_ISLANDS = {
  More: Titled,
  Steps: Plain,
  Step: Titled,
  Note: Plain,
  Careful: Plain,
  Links: Plain,
  Paths: Plain,
  Path: Schema.Struct({ track: Schema.Literals(["guides", "technical"]) }),
  SetupProgress: Plain,
  NameBook: Plain,
  StarterCategories: Plain,
  AddAccount: Plain,
  BankKey: Plain,
  BankLinks: Plain,
};

export const INLINE_ISLANDS = {
  Go: Schema.Struct({ page: AppPageSchema }),
  Key: Schema.Struct({ name: ShortcutSchema }),
};
