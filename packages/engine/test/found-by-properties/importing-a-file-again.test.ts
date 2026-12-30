import { Effect } from "effect";
import { beforeEach, expect, it } from "@effect/vitest";
import { scratch } from "../helpers.ts";
import type { Scratch } from "../helpers.ts";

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
