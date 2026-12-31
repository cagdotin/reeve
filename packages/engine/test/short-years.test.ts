import { beforeEach, describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { DatabaseSync } from "node:sqlite";
import { reopen, scratch } from "./helpers.ts";
import type { LooseInput, Scratch } from "./helpers.ts";

const TYPED = "0026-12-30";

const INTENDED = "2026-12-30";

let s: Scratch;

let account: string;

let transaction: string;

let category: string;

beforeEach(() =>
  Effect.gen(function* setUp() {
    s = yield* scratch;
    account = (yield* s.call("create_account", { name: "Checking" })).id;
    const groups = yield* s.call("list_categories");
    category = groups.flatMap((group) => group.categories).find((each) => !each.isIncome)?.id ?? "";
    const entry = { account, date: INTENDED, amount: -500, payee: "Grocer", category };
    transaction = (yield* s.call("create_transaction", entry)).id;
  }),
);

const refused = Effect.fnUntraced(function* refused(name: string, input: LooseInput) {
  const failure = yield* s.fails(name, input);
  expect(failure._tag).toBe("InvalidRequest");
  expect(failure.message).toContain("Write the year in full");
});

describe("a year typed as 0026", () => {
  it.effect("is refused wherever a day is stored", () =>
    Effect.gen(function* refusesDays() {
      const posting = { account, amount: -1 };
      const row = { date: TYPED, amount: -1 };
      yield* refused("create_transaction", { account, date: TYPED, amount: -1 });
      yield* refused("create_journal_entry", {
        date: TYPED,
        postings: [posting, { account: category, amount: 1 }],
      });
      yield* refused("update_transaction", { id: transaction, date: TYPED });
      yield* refused("update_transactions", { ids: [transaction], date: TYPED });
      yield* refused("create_account", { name: "Savings", balance: 1, date: TYPED });
      yield* refused("reconcile_account", { id: account, balance: 1, adjust: true, date: TYPED });
      yield* refused("import_transactions", { account, rows: [row] });
      yield* refused("create_schedule", { account, amount: -1, date: TYPED });
    }),
  );

  it.effect("is refused where a month is budgeted", () =>
    refused("set_budget", { month: "0026-12", category, amount: 1 }),
  );

  it.effect("is refused when a rule makes it", () =>
    Effect.gen(function* refusesRuleDate() {
      yield* s.call("create_rule", {
        conditions: [{ field: "notes", op: "is", value: "typo" }],
        actions: [{ op: "set", field: "date", value: TYPED }],
      });
      yield* refused("create_transaction", { account, date: INTENDED, amount: -1, notes: "typo" });
    }),
  );
});

describe("a book that already holds the year 0026", () => {
  beforeEach(() =>
    Effect.gen(function* storeShortYear() {
      const { file } = yield* s.call("get_book", {});
      const client = new DatabaseSync(file);
      client.prepare("UPDATE transactions SET date = 261230 WHERE id = ?").run(transaction);
      client.close();
      s = yield* reopen(s.home);
    }),
  );

  it.effect("lists it with its year, everywhere the day or its month shows", () =>
    Effect.gen(function* listsShortYear() {
      const { rows } = yield* s.call("list_transactions", { account });
      expect(rows.map((row) => row.date)).toEqual([TYPED]);
      expect((yield* s.call("get_transaction", { id: transaction })).date).toBe(TYPED);
      expect((yield* s.call("account_activity", {})).earliest).toBe("0026-12");
      expect((yield* s.call("payee_activity", {})).earliest).toBe(TYPED);
      yield* s.call("sankey_report", {});
    }),
  );

  it.effect("takes the year that was meant", () =>
    Effect.gen(function* correctsShortYear() {
      yield* s.call("update_transaction", { id: transaction, date: INTENDED });
      const { rows } = yield* s.call("list_transactions", { account });
      expect(rows.map((row) => row.date)).toEqual([INTENDED]);
    }),
  );
});
