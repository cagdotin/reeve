import { describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { HttpApiClientError } from "effect/http-api";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { TryCreateReceipt } from "#api/operations";
import { OpenBook } from "#books/components/OpenBook";
import { Pane, PaneMessage } from "#pane/components/Pane";
import { book, pane } from "#testing/fixtures";
import { NewReceiptNoDeps } from "./NewReceipt.ts";
import { StorePicker, StorePickerEvents } from "./StorePicker.ts";

const source = {
  transactionId: "t1",
  date: "2026-10-10",
  payeeId: "p1",
  payee: "Bakery",
  amount: -820,
};

const total = HtmlLocator.role("textbox", { name: "Total paid" });

const create = HtmlLocator.role("button", { name: "Create receipt" });

const paid = {
  params: { book: "b1" },
  payload: {
    date: "2026-10-10",
    total: 820,
    payeeId: "p1",
    payments: [{ transactionId: "t1" }],
  },
};

describe("NewReceipt", () => {
  it.effect("takes the store, day and total of the transaction that paid it", () =>
    Effect.gen(function* fromTransaction() {
      const scene = yield* HtmlScene.make(NewReceiptNoDeps, { source });
      scene
        .shared(OpenBook, book)
        .shared(Pane, pane)
        .expect(total)
        .toHaveValue("8.20")
        .click(create)
        .sent(Pane, PaneMessage.StartedSave())
        .expectExact(TryCreateReceipt.make(paid))
        .fail(
          TryCreateReceipt,
          new HttpApiClientError.HttpApiClientError({ kind: "TransportError" }),
        )
        .sent(Pane, PaneMessage.FailedSave({ message: "Can't reach reeve" }));
    }),
  );

  it.effect("needs a total that is not zero", () =>
    Effect.gen(function* needsTotal() {
      const scene = yield* HtmlScene.make(NewReceiptNoDeps, { source: null });
      scene
        .shared(OpenBook, book)
        .shared(Pane, pane)
        .childEmit(StorePicker, StorePickerEvents.Updated({ text: "Bakery", payeeId: null }))
        .expect(create)
        .toBeDisabled()
        .type(total, "0")
        .expect(create)
        .toBeDisabled()
        .type(total, "1.50")
        .expect(create)
        .toBeEnabled();
    }),
  );
});
