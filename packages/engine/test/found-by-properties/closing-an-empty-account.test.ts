import { Effect } from "effect";
import { today } from "@reeve/contract/rules";
import { beforeEach, expect, it } from "@effect/vitest";
import { scratch, present } from "../helpers.ts";
import type { RuleAction, Scratch } from "../helpers.ts";

let s: Scratch;

let empty: string;

beforeEach(() =>
  Effect.gen(function* setUp() {
    s = yield* scratch;
    empty = (yield* s.call("create_account", { name: "Empty" })).id;
  }),
);

const setsNotes: RuleAction[] = [{ op: "set", field: "notes", value: "seen" }];

it.effect("takes the account out of the rules that name it, as deleting a category does", () =>
  Effect.gen(function* takesTheAccountOutOfThe() {
    const needs = yield* s.call("create_rule", {
      conditions: [{ op: "is", field: "account", value: empty }],
      actions: setsNotes,
    });

    const moves = yield* s.call("create_rule", {
      conditions: [{ op: "contains", field: "notes", value: "x" }],
      actions: [{ op: "set", field: "account", value: empty }, ...setsNotes],
    });

    expect((yield* s.call("close_account", { id: empty })).deleted).toBe(true);
    yield* s.fails("get_rule", { id: needs.id });
    expect((yield* s.call("get_rule", { id: moves.id })).actions).toEqual(setsNotes);
    yield* s.call("undo");
    expect((yield* s.call("get_rule", { id: needs.id })).id).toBe(needs.id);
    expect((yield* s.call("get_rule", { id: moves.id })).actions).toHaveLength(2);
  }),
);

it.effect("takes the account's note with it", () =>
  Effect.gen(function* takesTheAccountSNoteWith() {
    yield* s.call("set_note", { id: empty, note: "old" });
    yield* s.call("close_account", { id: empty });
    yield* s.fails("set_note", { id: empty, note: "again" });
    yield* s.call("undo");
    expect((yield* s.call("set_note", { id: empty, note: "again" })).note).toBe("again");
  }),
);

it.effect("keeps an account a schedule needs, closed", () =>
  Effect.gen(function* keepsAnAccountAScheduleNeeds() {
    const schedule = yield* s.call("create_schedule", {
      account: empty,
      amount: -100,
      date: today(),
    });

    expect((yield* s.call("close_account", { id: empty })).deleted).toBe(false);

    const account = (yield* s.call("list_accounts", { closed: true })).find(
      (each) => each.id === empty,
    );

    expect(present(account).closed).toBe(true);
    expect((yield* s.call("get_schedule", { id: schedule.id })).id).toBe(schedule.id);
  }),
);
