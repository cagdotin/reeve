import { expect, it } from "@effect/vitest";
import { Effect, Fiber } from "effect";
import { DatabaseSync } from "node:sqlite";
import { afterEach, vi } from "vitest";
import { present, scratch } from "./helpers.ts";

const ROWS = 400;

const world = Effect.gen(function* world() {
  const s = yield* scratch;
  const account = (yield* s.call("create_account", { name: "Cash", type: "asset" })).id;
  const [group] = yield* s.call("list_categories");
  const [food] = present(group).categories.map(({ id }) => id);
  return { s, account, food: present(food) };
});

const lines = (count: number) =>
  Array.from({ length: count }, (_, index) => ({
    date: "2024-01-01",
    amount: -100 - index,
    payee: `Payee ${index % 7}`,
  }));

const largeApply = Effect.gen(function* largeApply() {
  const made = yield* world;
  const { s, account } = made;
  yield* s.call("import_transactions", { account, rows: lines(ROWS) });
  yield* s.call("create_rule", {
    conditions: [{ op: "lt", field: "amount", value: 0 }],
    actions: [{ op: "set", field: "notes", value: "seen" }],
  });
  const seen = Effect.map(
    s.call("list_transactions", { limit: ROWS + 1 }),
    ({ rows }) => rows.filter(({ notes }) => notes === "seen").length,
  );
  const applying = yield* Effect.forkChild(
    s.call("apply_rules", { conditions: [{ op: "lt", field: "amount", value: 0 }] }),
  );
  yield* Effect.yieldNow;
  return { ...made, seen, applying };
});

it.effect("a large apply lets others read, and their writes wait for it", () =>
  Effect.gen(function* letsOthersRead() {
    const { s, seen, applying } = yield* largeApply;
    expect(yield* seen).toBe(0);
    expect(applying.pollUnsafe()).toBeUndefined();
    yield* s.call("create_payee", { name: "Meanwhile" });
    expect(yield* seen).toBe(ROWS);
    expect((yield* Fiber.join(applying)).updated).toHaveLength(ROWS);
    yield* s.call("undo");
    expect(yield* seen).toBe(ROWS);
    yield* s.call("undo");
    expect(yield* seen).toBe(0);
  }),
);

it.effect("a large apply finishes when the one who asked is gone", () =>
  Effect.gen(function* finishes() {
    const { seen, applying } = yield* largeApply;
    yield* Fiber.interrupt(applying);
    expect(yield* seen).toBe(ROWS);
  }),
);

it.effect("a refused import leaves nothing behind and the book open for writing", () =>
  Effect.gen(function* leavesNothing() {
    const { s } = yield* world;
    const rows = lines(2);
    const refused = yield* s.fails("import_transactions", { account: "gone", rows });
    expect(refused._tag).toBe("NotFound");
    yield* s.call("create_payee", { name: "After" });
    expect((yield* s.call("list_transactions")).rows).toEqual([]);
  }),
);

afterEach(() => {
  vi.restoreAllMocks();
});

const ruleReads = Effect.fnUntraced(function* ruleReads(
  { s, account }: Effect.Success<typeof world>,
  count: number,
) {
  const prepare = vi.spyOn(DatabaseSync.prototype, "prepare");
  yield* s.call("import_transactions", { account, rows: lines(count) });
  yield* s.call("apply_rules", { conditions: [{ op: "lt", field: "amount", value: 0 }] });
  const reads = prepare.mock.calls.filter(([sql]) => /from "(?:rules|schedules)"/u.test(sql));
  prepare.mockRestore();
  return reads.length;
});

it.effect("an import and an apply read the rules once, not once per row", () =>
  Effect.gen(function* readOnce() {
    const made = yield* world;
    const few = yield* ruleReads(made, 2);
    expect(yield* ruleReads(made, 30)).toBe(few);
  }),
);

const at = (day: string) => ({ date: `2024-03-${day}`, payee: "Shop" });

it.effect("a rule learned while importing applies to the lines after it", () =>
  Effect.gen(function* learnsWhileImporting() {
    const { s, account, food } = yield* world;
    const entry = (day: string, amount: number) =>
      s.call("create_transaction", { account, amount, ...at(day) });
    yield* Effect.all([entry("01", -1), entry("02", -2), entry("03", -3)]);
    const { rows } = yield* s.call("import_transactions", {
      account,
      rows: [
        { ...at("01"), amount: -1, category: food },
        { ...at("02"), amount: -2, category: food },
        { ...at("03"), amount: -3, category: food },
        { ...at("20"), amount: -4 },
      ],
    });
    expect(rows.map(({ status }) => status)).toEqual(["update", "update", "update", "new"]);
    const added = yield* s.call("get_transaction", { id: present(rows[3]?.transactionId) });
    expect(added.postings.map(({ accountId }) => accountId)).toContain(food);
  }),
);
