import { Effect } from "effect";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "@effect/vitest";
import { scratch } from "./helpers.ts";
import type { RuleAction, RuleCondition, Scratch } from "./helpers.ts";

const isX: RuleCondition[] = [{ op: "is", field: "notes", value: "x" }];

const seen: RuleAction[] = [{ op: "set", field: "notes", value: "seen" }];

interface StoredRow {
  readonly conditions?: unknown;
  readonly actions?: unknown;
}

const bookWith = Effect.fnUntraced(function* bookWith(stored: StoredRow) {
  const s = yield* scratch;
  const { file } = yield* s.call("get_book");
  const account = (yield* s.call("create_account", { name: "Cash", type: "asset" })).id;
  const plain = (yield* s.call("create_rule", {
    stage: "post",
    conditions: [{ op: "lt", field: "amount", value: 0 }],
    actions: [{ op: "append-notes", value: "+" }],
  })).id;
  const odd = (yield* s.call("create_rule", { conditions: isX, actions: seen })).id;
  const row = { conditions: isX, actions: seen, ...stored };
  const client = new DatabaseSync(file);
  client
    .prepare("UPDATE rules SET conditions = ?, actions = ? WHERE id = ?")
    .run(JSON.stringify(row.conditions), JSON.stringify(row.actions), odd);
  client.close();
  return { s, account, plain, odd, row };
});

const listed = (s: Scratch) => s.call("list_rules");

const unread = (row: StoredRow, runs = false) => ({
  conditions: [],
  actions: [],
  unreadable: { ...row, runs },
});

const notesAfterRun = (s: Scratch, account: string) =>
  s.run("run_rules", { date: "2024-01-01", account, amount: -200, notes: "x" });

const expectSkipped = Effect.fnUntraced(function* expectSkipped(stored: StoredRow) {
  const { s, account, plain, odd, row } = yield* bookWith(stored);
  expect(yield* s.call("get_rule", { id: odd }), "get_rule shows it as stored").toMatchObject(
    unread(row),
  );
  expect(yield* listed(s), "the list says which rule it skipped").toMatchObject([
    { id: plain },
    { id: odd, ...unread(row) },
  ]);
  expect(yield* s.call("rule_activity")).toMatchObject({
    rules: [{ id: plain }],
    unreadable: [{ id: odd, ...unread(row), schedule: null }],
  });
  expect(yield* notesAfterRun(s, account), "a run applies the other rules").toMatchObject({
    notes: "x+",
  });
});

const expectRepaired = Effect.fnUntraced(function* expectRepaired(stored: StoredRow) {
  const { s, plain, odd } = yield* bookWith(stored);
  yield* s.run("update_rule", { id: odd, conditions: isX, actions: seen });
  expect(yield* listed(s), "it is back in the list").toMatchObject([
    { id: odd, conditions: isX, actions: seen },
    { id: plain },
  ]);
});

const expectDeleted = Effect.fnUntraced(function* expectDeleted(stored: StoredRow) {
  const { s, plain, odd } = yield* bookWith(stored);
  expect(yield* s.run("delete_rules", { ids: [odd] })).toEqual({ deleted: [odd], kept: [] });
  expect((yield* s.fails("get_rule", { id: odd }))._tag).toBe("NotFound");
  expect(yield* listed(s)).toMatchObject([{ id: plain }]);
});

const skipped: readonly (readonly [string, StoredRow])[] = [
  ["conditions that are no list", { conditions: { a: 1 } }],
  ["actions that are no list", { actions: "x" }],
  ["an odd condition among good ones", { conditions: [...isX, {}] }],
  ["an odd action among good ones", { actions: [...seen, {}] }],
  ["an unknown condition op", { conditions: [{ op: "nope", field: "notes", value: "x" }] }],
  ["an unknown condition field", { conditions: [{ op: "is", field: "nope", value: "x" }] }],
  ["an unknown action op", { actions: [{ op: "nope", value: 1 }] }],
  ["an unknown action field", { actions: [{ op: "set", field: "nope", value: 1 }] }],
];

const failedTheBook: readonly (readonly [string, StoredRow])[] = [
  ["null among the conditions", { conditions: [...isX, null] }],
  ["null among the actions", { actions: [...seen, null] }],
  ["a null template", { actions: [{ ...seen[0], template: null }] }],
];

const older: readonly (readonly [string, StoredRow, string])[] = [
  [
    "keys the contract does not name",
    { conditions: [{ ...isX[0], type: "string" }], actions: [{ ...seen[0], type: "string" }] },
    "seen+",
  ],
  [
    "the sign of an amount in options",
    { conditions: [{ op: "gt", field: "amount", value: 1, options: { outflow: true } }] },
    "seen+",
  ],
];

const runsUnsaid: readonly (readonly [string, StoredRow, string])[] = [
  [
    "a field only the engine knows",
    { conditions: [{ op: "is", field: "parent", value: false }] },
    "seen+",
  ],
  ["an action without its value", { actions: [{ op: "set", field: "notes" }] }, "+"],
  ["a number where the contract has text", { actions: [{ op: "append-notes", value: 3 }] }, "x3+"],
  [
    "a null field beside an op that takes none",
    { actions: [{ op: "link-schedule", field: null, value: null }] },
    "x+",
  ],
];

describe("a stored rule the contract does not know", () => {
  it.effect.each(skipped)("with %s is shown, and skipped by the list and a run", ([, stored]) =>
    expectSkipped(stored),
  );
  it.effect.each([...skipped, ...failedTheBook])("with %s can be deleted", ([, stored]) =>
    expectDeleted(stored),
  );
  it.effect.each(skipped)("with %s refuses a change of its stage alone", ([, stored]) =>
    Effect.gen(function* refusesAChangeOfItsStage() {
      const { s, odd, row } = yield* bookWith(stored);
      yield* s.fails("update_rule", { id: odd, stage: "pre" });
      expect(yield* s.call("get_rule", { id: odd }), "nothing was written").toMatchObject({
        ...unread(row),
        stage: "default",
      });
    }),
  );

  it.effect.each(older)("with %s is listed, runs and changes", ([, stored, notes]) =>
    Effect.gen(function* isListedRunsAndChanges() {
      const { s, account, odd, row } = yield* bookWith(stored);
      expect(yield* s.run("get_rule", { id: odd })).toMatchObject(row);
      expect(yield* listed(s)).toMatchObject([{ id: odd, ...row }, {}]);
      expect(yield* notesAfterRun(s, account)).toMatchObject({ notes });
      expect(yield* s.run("update_rule", { id: odd, stage: "pre" })).toMatchObject({
        ...row,
        stage: "pre",
      });
    }),
  );
});

describe("a stored rule that runs but that the contract has no form for", () => {
  it.effect.each(runsUnsaid)("with %s is told, runs and changes", ([, stored, notes]) =>
    Effect.gen(function* isToldRunsAndChanges() {
      const { s, account, plain, odd, row } = yield* bookWith(stored);
      expect(yield* s.call("get_rule", { id: odd })).toMatchObject(unread(row, true));
      expect(yield* listed(s)).toMatchObject([{ id: plain }, { id: odd, ...unread(row, true) }]);
      expect(yield* notesAfterRun(s, account)).toMatchObject({ notes });
      expect(yield* s.call("update_rule", { id: odd, stage: "pre" })).toMatchObject({
        ...unread(row, true),
        stage: "pre",
      });
    }),
  );
});

describe("changed: one unreadable rule no longer stops the others", () => {
  it.effect.each(failedTheBook)(
    "with %s is shown, and skipped by the list and a run",
    ([, stored]) => expectSkipped(stored),
  );

  it.effect.each([...skipped, ...failedTheBook])(
    "with %s is repaired by new conditions and actions",
    ([, stored]) => expectRepaired(stored),
  );

  it.effect.each<[string, StoredRow, object]>([
    ["conditions", { conditions: { a: 1 } }, { actions: seen }],
    ["actions", { actions: "x" }, { conditions: isX }],
    ["conditions", { conditions: [null] }, { actions: seen }],
    ["actions", { actions: [null] }, { conditions: isX }],
  ])("refuses to keep unreadable %s beside new values", ([, stored, change]) =>
    Effect.gen(function* refusesToKeepUnreadable() {
      const { s, odd, row } = yield* bookWith(stored);
      expect((yield* s.fails("update_rule", { id: odd, ...change }))._tag).toBe("InvalidRequest");
      expect(yield* s.call("get_rule", { id: odd }), "nothing was written").toMatchObject(
        unread(row),
      );
    }),
  );
});
