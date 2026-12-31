import { assert, describe, it } from "@effect/vitest";
import { account, bankLink, book } from "#testing/fixtures";
import { accountMenu } from "./account-menu.ts";
import {
  accountsToRetry,
  bankDifference,
  lastSynced,
  retryToast,
  syncReport,
  syncSummary,
} from "./bank.ts";
import { reckon } from "./reconcile.ts";

const labels = (fields: Parameters<typeof account>[1]) =>
  accountMenu(account("a", fields)).flatMap(({ items }) => items.map(({ label }) => label));

describe("an account's actions", () => {
  it("offers a closed account only what still makes sense", () => {
    assert.deepStrictEqual(labels({}), [
      "Import transactions…",
      "Banks…",
      "Export CSV",
      "Reconcile…",
      "Rename…",
      "Move off budget",
      "Close account…",
    ]);
    assert.include(labels({ onBudget: false }), "Move on budget");
    assert.deepStrictEqual(labels({ closed: true }), [
      "Banks…",
      "Export CSV",
      "Rename…",
      "Reopen account",
    ]);
  });
});

const with190 = (typed: string | null, adjust = false) =>
  reckon(book, { typed, adjust, cleared: 19_001 });

describe("reconciling", () => {
  it("is ready when the statement agrees, or the difference is to be booked", () => {
    assert.deepStrictEqual(with190(null), { balance: 19_001, difference: 0, ready: true });
    assert.deepStrictEqual(with190("1"), { balance: 100, difference: -18_901, ready: false });
    assert.isTrue(with190("1", true).ready);
    assert.deepStrictEqual(with190("one", true), { balance: null, difference: 0, ready: false });
  });
});

const synced = {
  account: "a",
  status: "ok",
  message: null,
  added: 1,
  updated: 0,
  unchanged: 4,
  dismissed: 0,
  conflicts: 0,
  bankBalance: null,
} as const;

describe("a linked account", () => {
  it("compares only a booked balance with the cleared one", () => {
    const link = bankLink("a", { bankBalance: 1000, cleared: 900 });
    assert.strictEqual(bankDifference(link), -100);
    assert.isNull(bankDifference({ ...link, bankBalanceBooked: false }));
    assert.isNull(bankDifference({ ...link, bankBalance: null }));
    assert.strictEqual(lastSynced(link), "Not synced yet");
  });

  it("sums a fetch up, naming only what happened", () => {
    assert.strictEqual(syncSummary(synced), "1 new, 0 updated");
    assert.strictEqual(
      syncSummary({ ...synced, dismissed: 2, conflicts: 1 }),
      "1 new, 0 updated, 2 left out, 1 to check",
    );
  });

  it("asks again only from its own toast", () => {
    assert.deepStrictEqual(accountsToRetry(retryToast(["a", "b"])), ["a", "b"]);
    assert.isNull(accountsToRetry("toast-1"));
  });
});

describe("what a sync reports", () => {
  const names = new Map([
    ["a", "Giro"],
    ["b", "Savings"],
    ["c", "Card"],
  ]);
  const second = { ...synced, account: "b", added: 2 };

  it("speaks of one account without naming it", () => {
    assert.deepStrictEqual(syncReport([synced], names), {
      type: "success",
      title: "Synced: 1 new, 0 updated",
    });
    assert.deepStrictEqual(syncReport([{ ...synced, status: "failed" }], names), {
      type: "error",
      title: "The bank did not answer",
    });
    assert.isNull(syncReport([], names));
  });

  it("adds several accounts up", () => {
    assert.deepStrictEqual(syncReport([synced, second], names), {
      type: "success",
      title: "Synced 2 accounts: 3 new, 0 updated",
    });
  });

  it("names the accounts that failed, together when the reason is the same", () => {
    const limited = { ...synced, status: "rate_limited", message: "Wait", added: 0 } as const;
    const ended = { ...limited, status: "reauth_required", message: "Ended" } as const;
    assert.deepStrictEqual(
      syncReport(
        [limited, { ...limited, account: "b" }, { ...ended, account: "c" }, second],
        names,
      ),
      {
        type: "error",
        title: "3 of 4 accounts had a problem: 2 new, 0 updated",
        description: "Giro, Savings: Wait. Card: Ended",
      },
    );
  });
});
