// @effect-diagnostics asyncFunction:off -- Vitest test bodies and fixtures drive Playwright, whose browser API is Promise-only.
import { NodeRuntime } from "@effect/platform-node";
import { addMonths, currentMonth, today } from "@reeve/contract/rules";
import { createOperations } from "@reeve/contract/operations";
import type { Operations } from "@reeve/contract/operations";
import { Console, Effect, Option, Schema } from "effect";
import { inOrder, present } from "../src/steps.ts";

type Run = Operations["run"];

export const seed = async (run: Run) => {
  const checking = await run("create_account", { name: "Everyday Checking", balance: 412_300 });
  const savings = await run("create_account", { name: "Rainy Day Savings", balance: 1_250_000 });
  const card = await run("create_account", { name: "Travel Card", balance: -84_210 });

  const brokerage = await run("create_account", {
    name: "Index Fund",
    balance: 3_180_000,
    onBudget: false,
  });

  const sixMonthsBack = `${addMonths(currentMonth(), -6)}-01`;
  const { rows } = await run("list_transactions", { limit: 10 });

  await inOrder(rows, async (row) => {
    await run("update_transaction", { id: row.transactionId, date: sixMonthsBack });
  });

  const groups = await run("list_categories", {});
  const usual = present(groups.find((group) => group.name === "Usual Expenses"));

  const named = (name: string) =>
    present(groups.flatMap((group) => group.categories).find((category) => category.name === name))
      .id;

  const food = named("Food");
  const general = named("General");
  const bills = named("Bills");
  const income = named("Income");
  const dining = await run("create_category", { name: "Dining out", groupId: usual.id });
  const transport = await run("create_category", { name: "Transport", groupId: usual.id });
  const fun = await run("create_category", { name: "Fun", groupId: usual.id });

  const budgets: readonly (readonly [string, number])[] = [
    [food, 45_000],
    [dining.id, 18_000],
    [transport.id, 12_000],
    [bills, 145_000],
    [general, 20_000],
    [fun.id, 15_000],
  ];

  const now = today();
  const dayOfMonth = Number(now.slice(8));

  const purchases: readonly (readonly [
    day: number,
    payee: string,
    category: string,
    cents: number,
    account: string,
  ])[] = [
    [2, "Corner Grocer", food, 6420, checking.id],
    [3, "City Transit", transport.id, 4900, checking.id],
    [5, "Noodle House", dining.id, 3250, card.id],
    [8, "Corner Grocer", food, 8915, checking.id],
    [11, "Hardware Barn", general, 2740, card.id],
    [12, "Cinema Paradiso", fun.id, 2400, card.id],
    [15, "Corner Grocer", food, 7130, checking.id],
    [18, "Noodle House", dining.id, 4180, card.id],
    [22, "Fresh Market", food, 5260, checking.id],
    [25, "Record Store", fun.id, 3600, card.id],
    [27, "City Transit", transport.id, 2100, checking.id],
  ];

  await inOrder([5, 4, 3, 2, 1, 0], async (back) => {
    const month = addMonths(currentMonth(), -back);
    const on = (day: number) => `${month}-${String(day).padStart(2, "0")}`;
    const happened = (day: number) => back > 0 || day <= dayOfMonth;

    if (happened(1)) {
      await run("create_transaction", {
        account: checking.id,
        date: on(1),
        amount: 345_000,
        payee: "Acme Payroll",
        category: income,
      });
    }

    if (happened(1)) {
      await run("create_transaction", {
        account: checking.id,
        date: on(1),
        amount: -120_000,
        payee: "Landlord",
        category: bills,
      });
    }

    if (happened(9)) {
      await run("create_transaction", {
        account: checking.id,
        date: on(9),
        amount: -6500,
        payee: "Power & Light",
        category: bills,
      });
    }

    if (happened(4)) {
      await run("create_transaction", {
        account: checking.id,
        date: on(4),
        amount: -30_000,
        transferAccount: savings.id,
      });
    }

    await inOrder(purchases, async ([day, payee, category, cents, account]) => {
      if (happened(day)) {
        await run("create_transaction", {
          account,
          date: on(day),
          amount: -Math.round(cents * (1 + ((back * 7) % 5) / 12)),
          payee,
          category,
          cleared: back > 0,
        });
      }
    });

    await inOrder(budgets, async ([category, amount]) => {
      await run("set_budget", { month, category, amount });
    });
  });

  await run("create_transaction", {
    account: checking.id,
    date: now,
    amount: -1899,
    payee: "Unknown Merchant",
  });
  await run("create_transaction", {
    account: card.id,
    date: now,
    amount: -4250,
    payee: "Bookshop",
    notes: "#gift for a friend",
  });

  await run("create_schedule", {
    name: "Rent",
    account: checking.id,
    amount: -120_000,
    amountOp: "is",
    date: `${addMonths(currentMonth(), 1)}-01`,
    frequency: "monthly",
  });
  await run("create_schedule", {
    name: "Gym",
    account: card.id,
    amount: -3500,
    amountOp: "isapprox",
    date: `${addMonths(currentMonth(), 1)}-06`,
    frequency: "monthly",
  });
  await run("create_schedule", {
    name: "Payroll",
    account: checking.id,
    amount: 345_000,
    amountOp: "is",
    date: `${addMonths(currentMonth(), 1)}-01`,
    frequency: "monthly",
  });

  await run("create_rule", {
    conditions: [{ field: "payee", op: "contains", value: "Grocer" }],
    actions: [{ op: "set", field: "category", value: food }],
    recategorize: false,
  });
  await run("create_rule", {
    conditions: [{ field: "payee", op: "contains", value: "Noodle" }],
    actions: [{ op: "set", field: "category", value: dining.id }],
    recategorize: false,
  });

  return { checking, savings, card, brokerage, food };
};

export class MissingServerUrl extends Schema.TaggedError<
  MissingServerUrl,
  { readonly brand: unique symbol }
>()("MissingServerUrl", {
  argv: Schema.Array(Schema.String),
  cause: Schema.Defect(),
}) {
  override get message() {
    return `No server URL in \`${this.argv.join(" ")}\`. Fix: run \`node seed.ts <server url>\`.`;
  }
}

const seedFromArgv = Effect.fn("Seed.run")(function* seedServerFromArgv(argv: readonly string[]) {
  const url = yield* Effect.fromOption(Option.fromNullishOr(argv.at(2))).pipe(
    Effect.mapError((cause) => new MissingServerUrl({ argv, cause })),
  );

  yield* Effect.promise(() => seed(createOperations(url).run));
  yield* Console.log("seeded");
});

if (import.meta.main) {
  NodeRuntime.runMain(seedFromArgv(process.argv));
}
