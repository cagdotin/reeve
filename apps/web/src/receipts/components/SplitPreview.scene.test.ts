import { describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { HttpApiClientError } from "effect/http-api";
import { Component } from "effect/ui";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";
import { TryApplyReceipt } from "#api/operations";
import { OpenBook } from "#books/components/OpenBook";
import { book } from "#testing/fixtures";
import { Notify } from "#toasts/services/Notify";
import { SplitPreview } from "./SplitPreview.ts";

const payment = {
  applied: false,
  transactionId: "t1",
  amount: 1500,
  date: "2026-10-01",
  payee: "Billa",
  account: "Checking",
  accountId: "a1",
  transactionAmount: -1500,
  linkedBy: null,
};

const props = { receipt: "r1", payment, automatic: false, lineCount: 2, uncategorized: 0 };

const preview = {
  transactionId: "t1",
  accountId: "a1",
  amount: -1500,
  receiptIds: ["r1"],
  splits: [
    { categoryId: "c1", category: "Food", amount: -1200 },
    { categoryId: "c2", category: "Household", amount: -300 },
  ],
  remainder: { amount: -300, categoryId: "c2" },
  spread: false,
  applied: false,
};

const apply = HtmlLocator.role("button", { name: "Apply to transaction" });

describe("SplitPreview", () => {
  it.effect("shows each category's money, what stays, and applies it", () =>
    Effect.gen(function* applies() {
      const scene = yield* HtmlScene.make(SplitPreview, props);
      scene
        .shared(OpenBook, book)
        .loaded("preview", preview)
        .expect(Locator.text("Food 12.00 · Household 3.00"))
        .toExist()
        .click(apply)
        .expectExact(
          TryApplyReceipt.make({
            params: { book: "b1", id: "r1" },
            payload: { transaction: "t1" },
          }),
        )
        .fail(
          TryApplyReceipt,
          new HttpApiClientError.HttpApiClientError({ kind: "TransportError" }),
        )
        .resolve(Notify, Component.noop);
    }),
  );

  it.effect("offers nothing to apply once the transaction carries it", () =>
    Effect.gen(function* applied() {
      const scene = yield* HtmlScene.make(SplitPreview, props);
      scene
        .shared(OpenBook, book)
        .loaded("preview", { ...preview, applied: true })
        .expect(apply)
        .toBeAbsent()
        .expect(Locator.text("Applied to the transaction"))
        .toExist();
    }),
  );

  it.effect("says what is missing before it can be applied", () =>
    Effect.gen(function* waits() {
      const scene = yield* HtmlScene.make(SplitPreview, { ...props, uncategorized: 1 });
      scene
        .shared(OpenBook, book)
        .expect(Locator.text("Categorize 1 more line to split the transaction."))
        .toExist()
        .expect(apply)
        .toBeDisabled();
    }),
  );
});
