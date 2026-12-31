import { Effect } from "effect";
import { beforeEach, expect, it } from "@effect/vitest";
import { scratch } from "../helpers.ts";
import type { Overrides, Scratch } from "../helpers.ts";

let s: Scratch;

let account: string;

beforeEach(() =>
  Effect.gen(function* setUp() {
    s = yield* scratch;
    account = (yield* s.call("create_account", { name: "Checking" })).id;
  }),
);

const csv = (...days: readonly string[]) =>
  ["Date,Payee,Notes,Amount", ...days.map((day) => `${day},Aldi,,25.00`)].join("\n");

it.effect("adds nothing the second time when a row's nearest match is another row's own", () =>
  Effect.gen(function* addsNothingTheSecondTimeWhen() {
    yield* s.call("create_transaction", {
      date: "2026-06-09",
      account,
      amount: 2500,
      payee: "Rewe",
    });
    const input = { account, fileName: "bank.csv", content: csv("2026-06-01", "2026-06-02") };
    const first = yield* s.call("import_transactions", input);
    expect(first.added).toHaveLength(1);
    expect(first.updated).toHaveLength(1);
    const second = yield* s.call("import_transactions", input);
    expect(second.added).toEqual([]);
    const { rows } = yield* s.call("list_transactions", { account });
    expect(rows).toHaveLength(2);
  }),
);

it.effect("keeps two rows alike but for their notes on their own transactions", () =>
  Effect.gen(function* keepsTwoRowsAlikeButFor() {
    yield* s.call("create_transaction", { date: "2026-06-06", account, amount: 2500 });
    const input = {
      account,
      fileName: "bank.csv",
      content: [
        "Date,Payee,Notes,Amount",
        "2026-06-09,Aldi,card 12,25.00",
        "2026-06-02,Aldi,,25.00",
        "2026-06-09,Aldi,,25.00",
      ].join("\n"),
    };
    yield* s.call("import_transactions", input);
    const second = yield* s.call("import_transactions", input);
    expect(second.added).toEqual([]);
    expect(second.updated).toEqual([]);
  }),
);

it.effect("still takes a transaction of the same payee a few days off", () =>
  Effect.gen(function* stillTakesATransactionOfThe() {
    yield* s.call("create_transaction", {
      date: "2026-06-05",
      account,
      amount: 2500,
      payee: "Aldi",
    });

    const { added, updated } = yield* s.call("import_transactions", {
      account,
      fileName: "bank.csv",
      content: csv("2026-06-02"),
    });
    expect(added).toEqual([]);
    expect(updated).toHaveLength(1);
  }),
);

const statement = (...lines: readonly string[]) => ({
  fileName: "bank.csv",
  content: ["Date,Payee,Notes,Amount", ...lines.map((line) => `${line},25.00`)].join("\n"),
});

type Entered = Omit<Overrides<"create_transaction", "account">, "amount">;

const importedTwice = Effect.fnUntraced(function* importedTwice(
  entered: readonly Entered[],
  lines: readonly string[],
) {
  for (const each of entered) {
    yield* s.call("create_transaction", { ...each, account, amount: 2500 });
  }
  const input = { account, ...statement(...lines) };
  const first = yield* s.call("import_transactions", input);
  const second = yield* s.call("import_transactions", input);
  expect({ added: second.added, updated: second.updated }).toEqual({ added: [], updated: [] });
  return first.rows.map((row) => row.status);
});

it.effect.each([
  {
    name: "an unnamed transaction on a row's day, seed 830098609",
    entered: [{ date: "2026-06-04" }, { date: "2026-06-03", payee: "Aldi" }],
    lines: ["2026-06-04,Aldi,", "2026-06-01,Aldi,card 12"],
    statuses: ["update", "update"],
  },
  {
    name: "an unnamed transaction nearer than a named one, seed 950989491",
    entered: [{ date: "2026-06-09", payee: "Rent" }, { date: "2026-06-02" }],
    lines: ["2026-06-02,Rent,", "2026-06-01,Rent,"],
    statuses: ["update", "new"],
  },
])("settles after one import beside $name", ({ entered, lines, statuses }) =>
  Effect.gen(function* settlesAfterOneImportBeside() {
    expect(yield* importedTwice(entered, lines)).toEqual(statuses);
  }),
);

it.effect("settles after one import when a rule renames the rows, seed 915066193", () =>
  Effect.gen(function* settlesAfterOneImportWhenA() {
    const shop = yield* s.call("create_payee", { name: "Shop" });
    yield* s.call("create_rule", {
      conditions: [{ op: "contains", field: "imported_payee", value: "e" }],
      actions: [{ op: "set", field: "payee", value: shop.id }],
      recategorize: false,
    });
    const statuses = yield* importedTwice(
      [{ date: "2026-06-09", payee: "Rewe" }, { date: "2026-06-04" }],
      ["2026-06-07,Rewe,", "2026-06-01,Rewe,"],
    );
    expect(statuses).toEqual(["update", "update"]);
  }),
);

it.effect("adds this week's purchase instead of shifting last week's matches along", () =>
  Effect.gen(function* addsThisWeekSPurchaseInstead() {
    yield* s.call("import_transactions", {
      account,
      ...statement("2026-06-01,Aldi,", "2026-06-08,Aldi,"),
    });
    const next = yield* s.call("import_transactions", {
      account,
      ...statement("2026-06-08,Aldi,", "2026-06-15,Aldi,"),
    });
    expect(
      next.rows.map((row) => row.status),
      "the latest row comes first",
    ).toEqual(["new", "duplicate"]);
  }),
);
