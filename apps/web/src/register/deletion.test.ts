import { assert, describe, it } from "@effect/vitest";
import { bankLink, book, posting, transaction } from "#testing/fixtures";
import {
  bankLines,
  copyOf,
  deletionOf,
  deletionTitle,
  deletionWords,
  needsConfirming,
} from "./deletion.ts";
import type { BankLine, HandEnteredCopy } from "./deletion.ts";

const link = bankLink("giro");

const fromBank = (id: string, amount = -1250) =>
  transaction(id, { postings: [posting("giro", { amount, importedId: `bank:${id}` })] });

const byHand = (id: string, date: string, amount = -1250) =>
  transaction(id, { date, payee: "Grocer by hand", postings: [posting("giro", { amount })] });

const deletion = (
  transactions: Parameters<typeof deletionOf>[0],
  copy: HandEnteredCopy | null = null,
) => deletionOf(transactions, bankLines(transactions, [link]), copy);

describe("deleting transactions", () => {
  it("asks nothing for one entered by hand", () => {
    assert.isFalse(needsConfirming(deletion([byHand("a", "2026-11-02")])));
  });

  it("says how far a linked account ends up from the bank", () => {
    const one = deletion([fromBank("a")]);

    assert.strictEqual(deletionTitle(one), "Delete a transaction from the bank?");
    assert.strictEqual(
      deletionWords(book, one)[0],
      "It came from Erste Bank, so deleting it does not undo the payment. Giro will be 12.50 off the bank.",
    );
  });

  it("adds the gaps up by account", () => {
    const some = deletion([fromBank("a"), fromBank("b", 250), byHand("c", "2026-11-02")]);

    assert.strictEqual(deletionTitle(some), "Delete 3 transactions?");
    assert.strictEqual(
      deletionWords(book, some)[0],
      "2 of the 3 came from the bank, so deleting does not undo those payments. Giro will be 10.00 off the bank.",
    );
  });

  it("counts an imported line of an account no longer linked as by hand", () => {
    const lines = bankLines([fromBank("a")], []);

    assert.deepStrictEqual(lines, []);
  });

  it("warns that a reconciled balance changes", () => {
    const reconciled = deletion([
      transaction("a", { postings: [posting("cash", { reconciled: true })] }),
    ]);

    assert.strictEqual(deletionTitle(reconciled), "Delete a reconciled transaction?");
    assert.deepStrictEqual(deletionWords(book, reconciled), [
      "One of these transactions is reconciled. Deleting changes a balance you already agreed with your statement.",
    ]);
  });
});

describe("the copy entered by hand", () => {
  const imported = fromBank("bank");

  const line: BankLine = { transaction: imported, link, amount: -1250 };

  it("is the nearest in time with the same amount, never the line itself", () => {
    const copy = copyOf(line, [
      imported,
      byHand("far", "2026-10-28"),
      byHand("near", "2026-11-01"),
      byHand("other", "2026-11-02", -1200),
      fromBank("another"),
    ]);

    assert.deepInclude(copy, { keep: "near", drop: "bank" });
  });

  it("is offered in words", () => {
    const copy = copyOf(line, [byHand("near", "2026-11-01")]);

    assert.include(
      deletionWords(book, deletion([imported], copy)),
      "It looks like Grocer by hand on 11/01/2026, entered by hand. Merge them to keep yours with the bank's line.",
    );
    assert.isNull(copyOf(line, [imported]));
  });
});
