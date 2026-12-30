import { Effect } from "effect";
import { today } from "@reeve/contract/rules";
import { beforeEach, expect, it } from "@effect/vitest";
import { scratch, present } from "../helpers.ts";
import type { Scratch } from "../helpers.ts";

let s: Scratch;

beforeEach(() =>
  Effect.gen(function* setUp() {
    s = yield* scratch;
  }),
);

it.effect("keeps the cleared mark on the line a merge replaces", () =>
  Effect.gen(function* keepsTheClearedMarkOnThe() {
    const { id: checking } = yield* s.call("create_account", { name: "Checking" });

    const { postings } = yield* s.call("create_transaction", {
      date: today(),
      account: checking,
      amount: -500,
    });

    const uncategorized = present(postings.find((each) => each.accountId !== checking)).accountId;

    const { id: keep } = yield* s.call("create_journal_entry", {
      date: today(),
      postings: [
        { account: checking, amount: -1000 },
        { account: uncategorized, amount: 1000, cleared: true },
      ],
    });

    const { id: drop } = present((yield* s.call("duplicate_transactions", { ids: [keep] }))[0]);
    const merged = yield* s.call("merge_transactions", { keep, drop });
    const line = merged.postings.find((each) => each.accountId === uncategorized);
    expect(present(line).cleared).toBe(true);
  }),
);
