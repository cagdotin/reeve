import type { Transaction } from "@reeve/contract";
import { Effect } from "effect";
import { beforeEach, describe, expect, it } from "@effect/vitest";
import { inBook, present, scratch } from "./helpers.ts";
import type { BookInput, RuleCondition, Scratch } from "./helpers.ts";

let s: Scratch;

let book: string;

let checking: string;

let savings: string;

let food: string;

let bills: string;

const call = inBook(
  () => s,
  () => book,
);

beforeEach(() =>
  Effect.gen(function* setUp() {
    s = yield* scratch;
    book = (yield* s.call("create_book", { name: "Test" })).id;
    checking = (yield* call("create_account", { name: "Checking" })).id;
    savings = (yield* call("create_account", { name: "Savings" })).id;
    const day = yield* call("create_category_group", { name: "Day to day" });
    const home = yield* call("create_category_group", { name: "Home" });
    food = (yield* call("create_category", { name: "Food", groupId: day.id })).id;
    bills = (yield* call("create_category", { name: "Bills", groupId: home.id })).id;
  }),
);

const HIT = "HIT";

const notesOn = (conditions: readonly RuleCondition[]) =>
  call("create_rule", { conditions, actions: [{ op: "set", field: "notes", value: HIT }] });

type Rows = NonNullable<BookInput<"import_transactions">["rows"]>;

const importRows = (rows: Rows, account = checking) =>
  call("import_transactions", { account, rows, derivePayees: false });

const every = Effect.gen(function* every() {
  const { rows } = yield* call("list_transactions", {});
  const found: Transaction[] = [];
  for (const id of new Set(rows.map((row) => row.transactionId))) {
    found.push(yield* call("get_transaction", { id }));
  }
  return found;
});

const hits = Effect.gen(function* hits() {
  return (yield* every).filter((each) => each.notes === HIT).map((each) => each.id);
});

const TEXT_OPS = ["contains", "doesNotContain", "matches"] as const;

const NAMES = [
  ["payee", "Grocer"],
  ["payee", "gROCer"],
  ["payee", "nobody"],
  ["payee_name", "gROCer"],
  ["account", "sav"],
  ["account", "Savings"],
  ["category", "foo"],
  ["category", "Food"],
  ["category_group", "Home"],
] as const;

const conditionsOnNames: readonly RuleCondition[] = [
  ...NAMES.flatMap(([field, value]) => TEXT_OPS.map((op) => ({ field, op, value }))),
  { field: "category", op: "is", value: null },
  { field: "category", op: "isNot", value: null },
  { field: "payee", op: "is", value: null },
  { field: "payee", op: "notOneOf", value: [] },
  { field: "notes", op: "hasTags", value: "no tag" },
];

describe("what the Rules page counts is what the rule does", () => {
  it.effect.each(conditionsOnNames)("on import, for %j", (condition) =>
    Effect.gen(function* countsWhatItDoes() {
      yield* call("create_payee", { name: "Corner Grocer" });
      const { id } = yield* notesOn([condition]);
      yield* importRows([
        { date: "2026-01-02", amount: -1, payee: "corner grocer", notes: "a" },
        { date: "2026-01-03", amount: -2, payee: "Grocer of a new name", category: food },
        { date: "2026-01-04", amount: -3, payee: "Landlord", category: bills, notes: "b" },
        { date: "2026-01-05", amount: -4, notes: "c" },
      ]);
      yield* importRows(
        [
          { date: "2026-01-06", amount: -5, payee: "Corner Grocer", category: bills, notes: "d" },
          { date: "2026-01-07", amount: -6, payee: "Landlord", notes: "e" },
        ],
        savings,
      );
      const written = { account: checking, date: "2026-01-08", notes: "f" };
      yield* call("create_transaction", { ...written, amount: -7, payee: "Corner Grocer" });
      yield* call("create_transaction", { ...written, amount: -8, payee: "A grocer just met" });
      const did = yield* hits;
      const preview = yield* call("preview_rule", { rule: id });
      const { rules } = yield* call("rule_activity", {});
      expect([...new Set(preview.rows.map((row) => row.transactionId))].toSorted()).toEqual(
        did.toSorted(),
      );
      expect(present(rules[0]).totalMatches).toBe(did.length);

      yield* call("apply_rules", { ids: (yield* every).map((each) => each.id) });
      expect((yield* hits).toSorted(), "running the rules again finds the same").toEqual(
        did.toSorted(),
      );
    }),
  );
});

describe("a rule on what a transfer has no value for", () => {
  it.effect.each([
    [{ field: "category", op: "is", value: null }, 0],
    [{ field: "category", op: "contains", value: "o" }, 0],
    [{ field: "payee", op: "is", value: null }, 1],
    [{ field: "payee", op: "doesNotContain", value: "grocer" }, 0],
  ] as const)("does what the page counts, for %j", ([condition, count]) =>
    Effect.gen(function* countsATransfer() {
      const { id } = yield* notesOn([condition]);
      yield* call("create_transaction", {
        account: checking,
        date: "2026-01-02",
        amount: -5,
        transferAccount: savings,
      });
      expect(yield* hits).toHaveLength(count);
      expect((yield* call("preview_rule", { rule: id })).transactions).toBe(count);
    }),
  );
});

describe("a rule on part of a name", () => {
  const grocer: RuleCondition = { field: "payee", op: "contains", value: "grocer" };

  it.effect("acts on a payee the same import creates, and on an entry being written", () =>
    Effect.gen(function* actsOnANewPayee() {
      yield* notesOn([grocer]);
      const { added } = yield* importRows([
        { date: "2026-01-02", amount: -1, payee: "Corner Grocer" },
        { date: "2026-01-02", amount: -2, payee: "Landlord" },
      ]);
      expect(yield* hits).toEqual([added[0]]);
      const entry = { account: checking, date: "2026-01-02", amount: -1 };
      expect(yield* call("run_rules", { ...entry, payee: "My GROCER" })).toMatchObject({
        notes: HIT,
      });
      expect(yield* call("run_rules", { ...entry, payee: "Landlord" })).toMatchObject({
        notes: null,
      });
    }),
  );

  it.effect("is not every payee when it lists none", () =>
    Effect.gen(function* listsNone() {
      yield* notesOn([{ field: "payee", op: "notOneOf", value: [] }]);
      yield* importRows([{ date: "2026-01-02", amount: -1, payee: "Corner Grocer" }]);
      expect(yield* hits).toEqual([]);
    }),
  );

  it.effect("reads the name a payee has now", () =>
    Effect.gen(function* readsTheNameNow() {
      const payee = (yield* call("create_payee", { name: "SPR 12" })).id;
      yield* notesOn([grocer]);
      const entry = { account: checking, date: "2026-01-02", amount: -1 };
      yield* call("update_payee", { id: payee, name: "Grocer" });
      expect(yield* call("run_rules", { ...entry, payee: "Grocer" })).toMatchObject({ notes: HIT });
      yield* call("update_payee", { id: payee, name: "Spar" });
      expect(yield* call("run_rules", { ...entry, payee: "Spar" })).toMatchObject({ notes: null });
    }),
  );

  it.effect.each(["payee", "payee_name"] as const)(
    "reads the %s an earlier rule gave, not the one that came",
    (field) =>
      Effect.gen(function* readsWhatAnEarlierRuleGave() {
        const to = (yield* call("create_payee", { name: "Corner Grocer" })).id;
        yield* call("create_rule", {
          stage: "pre",
          conditions: [{ field: "imported_payee", op: "is", value: "SPR 12" }],
          actions: [{ op: "set", field: "payee", value: to }],
        });
        yield* notesOn([{ field, op: "contains", value: "grocer" }]);
        yield* importRows([{ date: "2026-01-02", amount: -1, payee: "SPR 12" }]);
        expect(yield* hits).toHaveLength(1);
      }),
  );

  it.effect("reads the category, its group and the account an earlier rule gave", () =>
    Effect.gen(function* readsTheOtherNames() {
      yield* call("create_rule", {
        stage: "pre",
        conditions: [{ field: "imported_payee", op: "is", value: "SPR 12" }],
        actions: [
          { op: "set", field: "category", value: food },
          { op: "set", field: "account", value: savings },
        ],
      });
      yield* notesOn([
        { field: "category", op: "contains", value: "food" },
        { field: "category_group", op: "contains", value: "day" },
        { field: "account", op: "contains", value: "sav" },
      ]);
      yield* importRows([{ date: "2026-01-02", amount: -1, payee: "SPR 12" }]);
      expect(yield* hits).toHaveLength(1);
    }),
  );

  it.effect("changes no transaction that is already here when saved or shown", () =>
    Effect.gen(function* changesNothingBySelf() {
      yield* importRows([{ date: "2026-01-02", amount: -1, payee: "Corner Grocer" }]);
      yield* notesOn([grocer]);
      yield* call("rule_activity", {});
      yield* call("pending_rule_categories", {});
      expect(yield* hits).toEqual([]);
    }),
  );
});
