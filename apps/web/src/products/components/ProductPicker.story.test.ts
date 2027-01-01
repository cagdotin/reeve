import { describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { Component } from "effect/ui";
import { Story } from "effect/ui/testing";
import { AssignProduct, CreateProduct } from "#api/operations";
import { OpenBook } from "#books/components/OpenBook";
import { book } from "#testing/fixtures";
import { ProductPicker, ProductPickerMessage } from "./ProductPicker.ts";

const line = {
  id: "l1",
  text: "MILCH 1L",
  code: null,
  unit: null,
  itemCategoryId: null,
  productId: null,
  product: null,
};

describe("ProductPicker", () => {
  it.effect("keeps to the unticked boxes when the cell is left before the product is made", () =>
    Effect.gen(function* keepsUnticked() {
      const story = yield* Story.make(ProductPicker, { line, payeeId: "s1" });
      story
        .shared(OpenBook, book)
        .send(ProductPickerMessage.ToggledRemember({ remember: false }))
        .send(ProductPickerMessage.ToggledSimilar({ similar: false }))
        .send(ProductPickerMessage.PickedItem({ item: "create" }))
        .keepPending(CreateProduct)
        .send(ProductPickerMessage.Left())
        .resolve(CreateProduct, {
          id: "p2",
          name: "MILCH 1L",
          parentId: null,
          itemCategoryId: null,
          effectiveItemCategoryId: null,
          unit: "piece",
          size: null,
          sizeUnit: null,
          notes: null,
          archived: false,
          purchaseCount: 0,
          lastPrice: null,
        })
        .expectExact(
          AssignProduct.make({
            params: { book: "b1", line: "l1" },
            payload: { productId: "p2", remember: false, applyToSimilar: false },
          }),
        )
        .resolve(AssignProduct, Component.noop);
    }),
  );
});
