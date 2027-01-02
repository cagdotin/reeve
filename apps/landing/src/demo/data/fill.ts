import type { OperationName } from "@reeve/contract/catalog";
import type { Input, Output } from "@reeve/contract/operations";
import { addDays, addMonths, lastDay, monthOf } from "@reeve/contract/rules";
import { Effect } from "effect";
import {
  BILLS,
  CARD_PAID_ON,
  CURRENCY,
  INCOME,
  LAPTOP,
  LEFT_TO_BUDGET,
  OPENING,
  PLAN,
  SALARY,
  SAVED_EACH_MONTH,
  SPARE_MONEY,
  UNSORTED,
} from "./household.ts";
import type { Wallet } from "./household.ts";
import { dayOf, entriesIn, monthsUpTo } from "./purchases.ts";
import { ITEMS, KINDS, STORE, VISITS } from "./shopping.ts";
import type { ItemName } from "./shopping.ts";

export type Run<E, R> = <K extends OperationName>(
  name: K,
  input: Input<K>,
) => Effect.Effect<Output<K>, E, R>;

const DAYS_UNTIL_THE_BANK_BOOKS = 5;

type Ids = ReadonlyMap<string, string>;

const idIn = (ids: Ids, name: string) =>
  Effect.fromNullishOr(ids.get(name)).pipe(
    Effect.catchTag("NoSuchElementError", () =>
      Effect.die(new Error(`The demo data names ${name}, which it never made`)),
    ),
  );

const makeCategories = Effect.fnUntraced(function* makeCategories<E, R>(run: Run<E, R>) {
  const ids = new Map<string, string>();
  const income = yield* run("create_category_group", { name: INCOME.name, isIncome: true });
  for (const name of INCOME.categories) {
    const { id } = yield* run("create_category", { name, groupId: income.id });
    ids.set(name, id);
  }
  for (const group of PLAN) {
    const { id: groupId } = yield* run("create_category_group", { name: group.name });
    for (const { name, within } of group.categories) {
      const parent = within === undefined ? null : yield* idIn(ids, within);
      const { id } = yield* run("create_category", { name, groupId, parent });
      ids.set(name, id);
    }
  }
  return ids;
});

const nextDayOf = (today: string, day: number) => {
  const thisMonth = dayOf(monthOf(today), day);
  return thisMonth > today ? thisMonth : dayOf(addMonths(monthOf(today), 1), day);
};

const totalOf = (visit: (typeof VISITS)[number]) =>
  visit.bought.map(([name, quantity]) => {
    const unitPrice = Math.round(ITEMS[name].price * visit.prices);
    return { name, quantity, unitPrice, lineTotal: Math.round(unitPrice * quantity) };
  });

export const fillDemo = Effect.fnUntraced(function* fillDemo<E, R>(run: Run<E, R>, today: string) {
  const month = monthOf(today);
  const months = monthsUpTo(today);
  const isBooked = (date: string) => date < addDays(today, -DAYS_UNTIL_THE_BANK_BOOKS);

  yield* run("update_book", { name: "Demo budget", currency: CURRENCY });
  const categories = yield* makeCategories(run);
  const category = (name: string) => idIn(categories, name);

  const opened = lastDay(addMonths(month, -months.length));
  const checking = yield* run("create_account", {
    name: "Checking",
    balance: OPENING.checking,
    date: opened,
  });
  const card = yield* run("create_account", {
    name: "Credit Card",
    type: "liability",
    balance: 0,
    date: opened,
  });
  const savings = yield* run("create_account", {
    name: "Savings",
    balance: OPENING.savings,
    date: opened,
  });
  const wallets: Readonly<Record<Wallet, string>> = { checking: checking.id, card: card.id };

  const move = Effect.fnUntraced(function* move(date: string, amount: number, to: string) {
    if (date > today || amount <= 0) {
      return;
    }
    const cleared = isBooked(date);
    const { id } = yield* run("create_transaction", {
      account: checking.id,
      date,
      amount: -amount,
      transferAccount: to,
      cleared,
    });
    yield* run("update_transactions", { ids: [id], account: to, cleared });
  });

  const reconcile = Effect.fnUntraced(function* reconcile() {
    for (const account of yield* run("list_accounts", {})) {
      yield* run("reconcile_account", { id: account.id, balance: account.cleared });
    }
  });

  let owedOnCard = 0;
  for (const each of months) {
    if (each === month) {
      yield* reconcile();
    }
    yield* move(dayOf(each, SAVED_EACH_MONTH.day), SAVED_EACH_MONTH.amount, savings.id);
    yield* move(dayOf(each, CARD_PAID_ON), owedOnCard, card.id);
    const entries = entriesIn(each, today);
    for (const entry of entries) {
      yield* run("create_transaction", {
        account: wallets[entry.wallet],
        date: entry.date,
        amount: entry.amount,
        payee: entry.payee,
        category: yield* category(entry.category),
        cleared: isBooked(entry.date),
      });
    }
    owedOnCard = 0;
    for (const { amount, wallet } of entries) {
      owedOnCard -= wallet === "card" ? amount : 0;
    }
  }

  const kinds = new Map<string, string>();
  for (const [name, budgeted] of Object.entries(KINDS)) {
    const { id } = yield* run("create_item_category", {
      name,
      budgetCategoryId: yield* category(budgeted),
    });
    kinds.set(name, id);
  }
  const products = new Map<string, string>();
  for (const { kind, name, unit } of Object.values(ITEMS)) {
    const { id } = yield* run("create_product", {
      name,
      itemCategoryId: yield* idIn(kinds, kind),
      unit,
    });
    products.set(name, id);
  }
  const printedLine = Effect.fnUntraced(function* printedLine(line: {
    readonly name: ItemName;
    readonly quantity: number;
    readonly unitPrice: number;
    readonly lineTotal: number;
  }) {
    const { name, printed, unit } = ITEMS[line.name];
    return {
      text: printed,
      quantity: line.quantity,
      unit,
      unitPrice: line.unitPrice,
      lineTotal: line.lineTotal,
      productId: yield* idIn(products, name),
    };
  });
  for (const visit of VISITS) {
    const date = addDays(today, -visit.daysAgo);
    const bought = totalOf(visit);
    const total = bought.reduce((sum, { lineTotal }) => sum + lineTotal, 0);
    const paid = yield* run("create_transaction", {
      account: checking.id,
      date,
      amount: -total,
      payee: STORE,
      category: yield* category("Groceries"),
      cleared: isBooked(date),
    });
    const { receipt } = yield* run("create_receipt", {
      payee: STORE,
      date,
      total,
      lines: yield* Effect.all(bought.map((line) => printedLine(line))),
      payments: [{ transactionId: paid.id }],
    });
    if (visit.split) {
      yield* run("apply_receipt_to_transaction", { id: receipt.id });
    }
  }

  for (const { amount, daysAgo, payee, wallet } of UNSORTED) {
    yield* run("create_transaction", {
      account: wallets[wallet],
      date: addDays(today, -daysAgo),
      amount: -amount,
      payee,
      cleared: false,
    });
  }

  const planned = PLAN.flatMap((group) => group.categories).filter(({ budget }) => budget > 0);
  const spare = yield* category(SPARE_MONEY);
  for (const each of months) {
    for (const { budget, name } of planned) {
      yield* run("set_budget", { month: each, category: yield* category(name), amount: budget });
    }
    const { months: shown } = yield* run("get_budget", { month: each });
    const summary = shown[0]?.summary;
    if (summary?.type === "envelope") {
      const left = summary.toBudget - (each === month ? LEFT_TO_BUDGET : 0);
      yield* run("set_budget", { month: each, category: spare, amount: Math.max(0, left) });
    }
  }
  yield* run("set_category_targets", {
    category: yield* category(LAPTOP.category),
    targets: [
      {
        type: "by",
        priority: 0,
        amount: LAPTOP.price,
        month: addMonths(month, LAPTOP.monthsAhead),
        repeat: null,
        spendFrom: null,
      },
    ],
  });

  yield* run("create_schedule", {
    name: "Salary",
    payee: SALARY.payee,
    account: checking.id,
    amount: SALARY.amount,
    date: nextDayOf(today, SALARY.day),
    frequency: "monthly",
    category: yield* category(SALARY.category),
    postsTransaction: true,
  });
  for (const bill of BILLS) {
    yield* run("create_schedule", {
      name: bill.name,
      payee: bill.payee,
      account: wallets[bill.wallet],
      amount: -bill.amount,
      date: nextDayOf(today, bill.day),
      frequency: "monthly",
      category: yield* category(bill.category),
      postsTransaction: true,
    });
  }
});
