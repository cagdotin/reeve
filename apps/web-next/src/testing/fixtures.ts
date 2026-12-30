import type { Book, Payee, PayeeActivity } from "@reeve/contract";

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

export const payee = (name: string, fields: Partial<Payee> = {}): Payee => ({
  id: name,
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

export const pane = {
  request: null,
  opened: 1,
  open: true,
  saving: false,
  saveAsked: false,
  asking: false,
  error: null,
};
