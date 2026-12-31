import { Effect } from "effect";
import { today } from "@reeve/contract/rules";
import { beforeEach, expect, it } from "@effect/vitest";
import { scratch, present } from "../helpers.ts";
import type { Scratch } from "../helpers.ts";

let s: Scratch;

let empty: string;

const accountNow = Effect.fnUntraced(function* accountNow() {
  const accounts = yield* s.call("list_accounts", { closed: true });
  return present(accounts.find((each) => each.id === empty));
});

beforeEach(() =>
  Effect.gen(function* setUp() {
    s = yield* scratch;
    empty = (yield* s.call("create_account", { name: "Empty" })).id;
  }),
);

it.effect("keeps the account, its note and the rules that name it", () =>
  Effect.gen(function* keepsTheAccountItsNoteAnd() {
    yield* s.call("set_note", { id: empty, note: "old" });
    const { id } = yield* s.call("create_rule", {
      conditions: [{ op: "is", field: "account", value: empty }],
      actions: [{ op: "set", field: "notes", value: "seen" }],
    });
    const rule = yield* s.call("get_rule", { id });
    yield* s.call("close_account", { id: empty });
    expect(yield* accountNow()).toMatchObject({ closed: true, notes: "old" });
    expect(yield* s.call("get_rule", { id })).toEqual(rule);
    yield* s.call("undo");
    expect(yield* accountNow()).toMatchObject({ closed: false, notes: "old" });
    yield* s.call("redo");
    yield* s.call("reopen_account", { id: empty });
    expect(yield* accountNow()).toMatchObject({ closed: false, notes: "old" });
  }),
);

it.effect("keeps the schedule that names it", () =>
  Effect.gen(function* keepsTheScheduleThatNamesIt() {
    const schedule = yield* s.call("create_schedule", {
      account: empty,
      amount: -100,
      date: today(),
    });
    yield* s.call("close_account", { id: empty });
    expect((yield* accountNow()).closed).toBe(true);
    expect((yield* s.call("get_schedule", { id: schedule.id })).id).toBe(schedule.id);
  }),
);
