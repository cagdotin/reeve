import { Effect } from "effect";
import { today } from "@reeve/contract/rules";
import { beforeEach, expect, it } from "@effect/vitest";
import { scratch } from "../helpers.ts";
import type { Scratch } from "../helpers.ts";

let s: Scratch;

beforeEach(() =>
  Effect.gen(function* setUp() {
    s = yield* scratch;
  }),
);

it.effect("unlinks the transactions it posted, and undo links them again", () =>
  Effect.gen(function* unlinksTheTransactionsItPostedAnd() {
    const account = (yield* s.call("create_account", { name: "Checking" })).id;
    const schedule = yield* s.call("create_schedule", { account, amount: -100, date: today() });
    const { id } = yield* s.call("post_schedule_transaction", { id: schedule.id });
    expect((yield* s.call("get_transaction", { id })).scheduleId).toBe(schedule.id);
    yield* s.call("delete_schedule", { id: schedule.id });
    expect((yield* s.call("get_transaction", { id })).scheduleId).toBe(null);
    yield* s.call("undo");
    expect((yield* s.call("get_transaction", { id })).scheduleId).toBe(schedule.id);
  }),
);
