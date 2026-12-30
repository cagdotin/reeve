import { assert, describe, it } from "@effect/vitest";
import { account, bankLink, book } from "#testing/fixtures";
import { accountMenu } from "./account-menu.ts";
import { accountToRetry, bankDifference, lastFetched, retryToast, syncSummary } from "./bank.ts";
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

describe("a linked account", () => {
  it("compares only a booked balance with the cleared one", () => {
    const link = bankLink("a", { bankBalance: 1000, cleared: 900 });

    assert.strictEqual(bankDifference(link), -100);
    assert.isNull(bankDifference({ ...link, bankBalanceBooked: false }));
    assert.isNull(bankDifference({ ...link, bankBalance: null }));
    assert.strictEqual(lastFetched(link), "Not fetched yet");
  });

  it("sums a fetch up, naming only what happened", () => {
    const result = {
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

    assert.strictEqual(syncSummary(result), "1 new, 0 updated");
    assert.strictEqual(
      syncSummary({ ...result, dismissed: 2, conflicts: 1 }),
      "1 new, 0 updated, 2 left out, 1 to check",
    );
  });

  it("asks again only from its own toast", () => {
    assert.strictEqual(accountToRetry(retryToast("a")), "a");
    assert.isNull(accountToRetry("toast-1"));
  });
});
