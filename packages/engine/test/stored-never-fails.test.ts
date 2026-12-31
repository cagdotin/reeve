import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import type { Schema } from "effect";
import { DatabaseSync } from "node:sqlite";
import { today } from "@reeve/contract/rules";
import { present, scratch } from "./helpers.ts";
import type { RuleAction, RuleCondition, Scratch } from "./helpers.ts";

const isX: RuleCondition[] = [{ op: "is", field: "notes", value: "x" }];

const seen: RuleAction[] = [{ op: "set", field: "notes", value: "seen" }];

const sets = (field: string, value: Schema.Json) =>
  JSON.stringify([
    { op: "set", field, value },
    { op: "append-notes", value: "odd" },
  ]);

const line = (action: Record<string, Schema.Json>) =>
  JSON.stringify([{ op: "set-split-amount", ...action }]);

const onX = JSON.stringify(isX);

const payeeAndNull = (payee: string) => [{ op: "is", field: "payee", value: payee }, null];

const plainly = JSON.stringify(seen);

const onDate = (value: Schema.Json) => JSON.stringify([{ op: "isapprox", field: "date", value }]);

const never = {
  start: "2025-02-09",
  frequency: "monthly",
  interval: 12,
  patterns: [{ type: "day", value: 31 }],
};

const oddRules: readonly (readonly [string, string, string])[] = [
  ["conditions that are not JSON", "{oops", plainly],
  ["actions that are not JSON", onX, ""],
  ["conditions that are no list", '{"a":1}', plainly],
  ["null among the conditions", '[{"op":"is","field":"notes","value":"x"},null]', plainly],
  ["null among the actions", onX, '[{"op":"set","field":"notes","value":"seen"},null]'],
  ["a schedule to link that is no id", onX, '[{"op":"link-schedule","value":{"a":1}}]'],
  ["a date that is no day", onX, sets("date", "banana")],
  ["a date that is null", onX, sets("date", null)],
  ["an amount that is text", onX, sets("amount", "x")],
  ["an amount with a fraction", onX, sets("amount", 1.5)],
  ["notes that are no text", onX, sets("notes", { a: 1 })],
  ["a payee that is no id", onX, sets("payee", { a: 1 })],
  ["an imported payee that is no text", onX, sets("imported_payee", { a: 1 })],
  ["a category that is no id", onX, sets("category", { a: 1 })],
  ["an account that is no id", onX, sets("account", { a: 1 })],
  ["half a split line", onX, line({ splitIndex: 1.5, method: "fixed-amount", value: 5 })],
  ["a split line past any split", onX, line({ splitIndex: 1e9, method: "remainder" })],
  ["notes to add that are no text", onX, '[{"op":"append-notes","value":{"a":1}}]'],
  [
    "a day of the month in quotes",
    onDate({ ...never, patterns: [{ type: "day", value: "29" }] }),
    plainly,
  ],
  ["a recurrence with no date at all", onDate(never), plainly],
  ["a split amount that is text", onX, line({ splitIndex: 1, method: "fixed-amount", value: "a" })],
  [
    "a split percent that is text",
    onX,
    line({ splitIndex: 1, method: "fixed-percent", value: "a" }),
  ],
];

interface World {
  readonly s: Scratch;
  readonly file: string;
  readonly account: string;
  readonly category: string;
}

const inFile = ({ file }: World, statement: string, values: readonly string[]) => {
  const db = new DatabaseSync(file);
  expect(db.prepare(statement).run(...values).changes).toBe(1);
  db.close();
};

const world = Effect.gen(function* world() {
  const s = yield* scratch;
  const { file } = yield* s.call("get_book");
  const account = (yield* s.call("create_account", { name: "Cash", type: "asset" })).id;
  const [group] = yield* s.call("list_categories");
  const category = present(present(group).categories[0]).id;
  return { s, file, account, category };
});

const everythingElseWorks = Effect.fnUntraced(function* everythingElseWorks({ s, account }: World) {
  const [target, merged, gone] = yield* Effect.all(
    ["One", "Two", "Three"].map((name) => s.call("create_payee", { name })),
  );
  const needs = yield* s.call("create_rule", {
    conditions: [{ op: "is", field: "payee", value: present(gone).id }],
    actions: [{ op: "append-notes", value: "+" }],
  });
  const empty = (yield* s.call("create_account", { name: "Empty", type: "asset" })).id;
  const entry = { date: "2024-01-01", account, amount: -200, notes: "x" };
  const { id } = yield* s.call("create_transaction", entry);
  yield* s.call("import_transactions", {
    account,
    rows: [{ date: "2024-02-01", amount: -200, notes: "x" }],
  });
  yield* s.call("apply_rules", { ids: [id] });
  yield* s.call("run_rules", entry);
  yield* s.call("pending_rule_categories");
  yield* s.call("transaction_rules", { id });
  yield* s.call("list_rules");
  yield* s.call("rule_activity");
  yield* s.call("payee_activity");
  yield* s.call("list_schedules");
  yield* s.call("schedule_activity");
  yield* s.call("list_scheduled_transactions");
  yield* s.call("forecast_balances", { to: "2030-01-01" });
  yield* s.call("run_schedules");
  yield* s.call("merge_payees", { target: present(target).id, merge: [present(merged).id] });
  yield* s.call("delete_payees", { ids: [present(gone).id] });
  expect((yield* s.fails("get_rule", { id: needs.id }))._tag).toBe("NotFound");
  expect(yield* s.call("close_account", { id: empty })).toEqual({ id: empty });
});

const restoredFrom = Effect.fnUntraced(function* restoredFrom({ s }: World) {
  const folder = yield* s.files.makeTempDirectoryScoped({ prefix: "reeve-backup-" });
  const path = s.path.join(folder, "backup.sqlite");
  yield* s.call("export_book", { path });
  return yield* s.call("restore_book", { path });
});

describe("one stored rule reeve cannot read", () => {
  it.effect.each(oddRules)(
    "with %s fails nothing else, is told, and goes",
    ([, conditions, actions]) =>
      Effect.gen(function* failsNothingElse() {
        const made = yield* world;
        const { s } = made;
        const rule = (yield* s.call("create_rule", { conditions: isX, actions: seen })).id;
        inFile(made, "UPDATE rules SET conditions = ?, actions = ? WHERE id = ?", [
          conditions,
          actions,
          rule,
        ]);
        yield* everythingElseWorks(made);
        const told = (yield* s.call("list_rules")).filter((each) => each.unreadable !== undefined);
        expect(told).toMatchObject([{ id: rule, unreadable: { runs: false } }]);
        expect((yield* restoredFrom(made)).unreadable).toEqual({ rules: [rule], schedules: [] });
        expect(yield* s.call("delete_rules", { ids: [rule] })).toEqual({
          deleted: [rule],
          kept: [],
        });
        expect(yield* s.call("list_rules")).toEqual([]);
      }),
  );

  it.effect("refuses to save a rule that sets what is no value", () =>
    Effect.gen(function* refusesToSave() {
      const { s } = yield* world;
      const input = { conditions: isX, actions: [{ op: "set", field: "date", value: "banana" }] };
      expect((yield* s.fails("create_rule", input))._tag).toBe("InvalidRequest");
    }),
  );

  it.effect("follows a payee merge and keeps what it cannot read", () =>
    Effect.gen(function* followsAMerge() {
      const made = yield* world;
      const { s } = made;
      const [from, to] = yield* Effect.all(
        ["From", "To"].map((name) => s.call("create_payee", { name })),
      );
      const rule = (yield* s.call("create_rule", { conditions: isX, actions: seen })).id;
      inFile(made, "UPDATE rules SET conditions = ? WHERE id = ?", [
        JSON.stringify(payeeAndNull(present(from).id)),
        rule,
      ]);
      yield* s.call("merge_payees", { target: present(to).id, merge: [present(from).id] });
      expect((yield* s.call("get_rule", { id: rule })).unreadable?.conditions).toEqual(
        payeeAndNull(present(to).id),
      );
    }),
  );
});

const monthly = { start: "2024-01-01", frequency: "monthly", interval: 1 };

const oddDates: readonly (readonly [string, unknown])[] = [
  ["no start", { frequency: "monthly" }],
  ["a start that is no day", { ...monthly, start: "banana" }],
  ["an unknown frequency", { ...monthly, frequency: "sometimes" }],
  ["an interval below zero", { ...monthly, interval: -2 }],
  ["patterns that are no list", { ...monthly, patterns: { a: 1 } }],
  ["a day no month has", { ...monthly, patterns: [{ type: "day", value: 99 }] }],
  ["an end that is no day", { ...monthly, endMode: "on_date", endDate: "x" }],
  ["a word", "banana"],
  ["null", null],
];

const twoSchedules = Effect.gen(function* twoSchedules() {
  const made = yield* world;
  const make = (name: string, amount: number) =>
    made.s.call("create_schedule", {
      name,
      account: made.account,
      amount,
      date: today(),
      frequency: "monthly",
      postsTransaction: true,
    });
  const healthy = yield* make("Rent", -5000);
  const odd = yield* make("Phone", -1500);
  const change = (from: string, to: string) => {
    inFile(
      made,
      "UPDATE rules SET conditions = replace(conditions, ?1, ?2), actions = replace(actions, ?1, ?2) WHERE id = ?3 AND (instr(conditions, ?1) OR instr(actions, ?1))",
      [from, to, odd.ruleId],
    );
  };
  const posted = (id: string) =>
    Effect.map(made.s.call("list_transactions"), ({ rows }) =>
      rows.filter((row) => row.scheduleId === id).map((row) => row.amount),
    );
  return { ...made, healthy, odd, change, posted };
});

const oddAmounts: readonly (readonly [string, string])[] = [
  ["a fractional amount", "-15.5"],
  ["a range with a fraction", '{"num1":-1.5,"num2":-3}'],
];

const oddParts: readonly (readonly [string, string, (made: World) => string])[] = [
  ["an account that is a category", '"account","value":"', ({ category }) => category],
  ["an account the book does not have", '"account","value":"', () => "gone"],
];

describe("one stored schedule reeve cannot read", () => {
  it.effect.each(oddDates)(
    "with %s for a date fails nothing else and never posts by itself",
    ([, date]) =>
      Effect.gen(function* neverPostsByItself() {
        const made = yield* twoSchedules;
        const { s, healthy, odd, posted } = made;
        inFile(made, "UPDATE rules SET conditions = ? WHERE id = ?", [
          JSON.stringify([
            { op: "is", field: "account", value: made.account },
            { op: "isapprox", field: "amount", value: -1500 },
            { op: "isapprox", field: "date", value: date },
          ]),
          odd.ruleId,
        ]);
        yield* everythingElseWorks(made);
        yield* s.call("run_schedules");
        expect(yield* posted(healthy.id)).toEqual([-5000]);
        expect(yield* posted(odd.id)).toEqual([]);
        const told = (yield* s.call("list_schedules")).filter(
          (each) => each.unreadable !== undefined,
        );
        expect(told).toHaveLength(1);
        expect(told[0]?.id).toBe(odd.id);
        expect(told[0]?.unreadable).toContain("date");
        expect((yield* restoredFrom(made)).unreadable.schedules).toEqual([odd.id]);
        yield* s.call("update_schedule", { id: odd.id, date: today(), frequency: "monthly" });
        expect((yield* s.call("get_schedule", { id: odd.id })).unreadable).toBeUndefined();
        expect(yield* s.call("delete_schedule", { id: odd.id })).toEqual({ deleted: odd.id });
      }),
  );

  it.effect.each(oddParts)("with %s does not stop the others posting", ([, part, value]) =>
    Effect.gen(function* doesNotStopTheOthers() {
      const made = yield* twoSchedules;
      const { s, account, healthy, odd, change, posted } = made;
      change(`${part}${account}`, `${part}${value(made)}`);
      yield* s.call("run_schedules");
      expect(yield* posted(healthy.id)).toEqual([-5000]);
      expect(yield* posted(odd.id)).toEqual([]);
      expect((yield* s.call("get_schedule", { id: odd.id })).unreadable).toContain("account");
    }),
  );

  it.effect.each(oddAmounts)("with %s says why it is not posted", ([, amount]) =>
    Effect.gen(function* saysWhy() {
      const { s, healthy, odd, change, posted } = yield* twoSchedules;
      change("-1500", amount);
      yield* s.call("run_schedules");
      expect(yield* posted(healthy.id)).toEqual([-5000]);
      expect(yield* posted(odd.id)).toEqual([]);
      expect((yield* s.call("get_schedule", { id: odd.id })).unreadable).toContain("amount");
    }),
  );

  it.effect("with a category that is an account posts without one", () =>
    Effect.gen(function* postsWithoutACategory() {
      const { s, account, category, healthy, odd, change, posted } = yield* twoSchedules;
      yield* s.call("update_schedule", { id: odd.id, category });
      change(category, account);
      yield* s.call("run_schedules");
      expect(yield* posted(healthy.id)).toEqual([-5000]);
      expect(yield* posted(odd.id)).toEqual([-1500]);
      expect((yield* s.call("get_schedule", { id: odd.id })).unreadable).toContain("category");
    }),
  );

  it.effect("with a next date that is no day does not stop the others posting", () =>
    Effect.gen(function* nextDateIsNoDay() {
      const made = yield* twoSchedules;
      const { s, healthy, odd, posted } = made;
      inFile(made, "UPDATE schedules SET next_date = 5 WHERE id = ?", [odd.id]);
      yield* everythingElseWorks(made);
      expect(yield* posted(healthy.id)).toEqual([-5000]);
      expect(yield* posted(odd.id)).toEqual([]);
      const told = yield* s.call("get_schedule", { id: odd.id });
      expect(told.nextDate).toBeNull();
      expect(told.unreadable).toContain("next date");
    }),
  );
});

describe("the upcoming length", () => {
  it.effect("is checked by schedule_activity as by list_schedules", () =>
    Effect.gen(function* isChecked() {
      const { s } = yield* world;
      const input = { upcomingLength: "soon" };
      const refused = yield* s.fails("list_schedules", input);
      expect(refused._tag).toBe("InvalidRequest");
      expect(yield* s.fails("schedule_activity", input)).toEqual(refused);
    }),
  );
});
