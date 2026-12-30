import { Effect } from "effect";
import { currentMonth, today } from "@reeve/contract/rules";
import { beforeEach, expect, it } from "@effect/vitest";
import { scratch, present, envelopeOf } from "../helpers.ts";
import type { Scratch } from "../helpers.ts";

let s: Scratch;

let checking: string;

let savings: string;

let uncategorized: string;

beforeEach(() =>
  Effect.gen(function* setUp() {
    s = yield* scratch;
    checking = (yield* s.call("create_account", { name: "Checking", balance: 100_000 })).id;
    savings = (yield* s.call("create_account", { name: "Savings", onBudget: false })).id;
    yield* s.call("create_transaction", { date: today(), account: checking, amount: -100 });
    const ledger = yield* s.call("list_ledger_accounts");
    uncategorized = present(ledger.find((each) => each.system === "uncategorized")).id;
  }),
);

const toBudget = Effect.fnUntraced(function* toBudget() {
  return envelopeOf((yield* s.call("get_budget", { month: currentMonth() })).months[0]).toBudget;
});

it.effect(
  "refuses a transfer that counts against Uncategorized, whose money no envelope holds",
  () =>
    Effect.gen(function* refusesATransferThatCountsAgainst() {
      const before = yield* toBudget();

      const failure = yield* s.fails("create_transaction", {
        date: today(),
        account: checking,
        amount: -1000,
        transferAccount: savings,
        category: uncategorized,
      });

      expect(failure.message).toContain("not a category");
      expect(yield* toBudget()).toBe(before);
    }),
);

it.effect("refuses the same in a journal entry and in rewritten postings", () =>
  Effect.gen(function* refusesTheSameInAJournal() {
    const postings = [
      { account: checking, amount: -1000 },
      { account: savings, amount: 1000, category: uncategorized },
    ];

    const journal = yield* s.fails("create_journal_entry", { date: today(), postings });
    expect(journal.message).toContain("not a category");

    const { id } = yield* s.call("create_transaction", {
      date: today(),
      account: checking,
      amount: -1000,
      transferAccount: savings,
    });

    const rewrite = yield* s.fails("update_transaction", { id, postings });
    expect(rewrite.message).toContain("not a category");
  }),
);
