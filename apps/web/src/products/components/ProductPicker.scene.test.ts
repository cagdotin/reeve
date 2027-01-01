import { describe, it } from "@effect/vitest";
import type { Product } from "@reeve/contract/catalog";
import { Effect } from "effect";
import { Component } from "effect/ui";
import { HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";
import { Picker, PickerEvents } from "@reeve/ui/picker";
import { AssignProduct, CreateProduct } from "#api/operations";
import { OpenBook } from "#books/components/OpenBook";
import { book } from "#testing/fixtures";
import { ProductPicker } from "./ProductPicker.ts";

const line = {
  id: "l1",
  text: "MILCH 1L",
  code: null,
  unit: "l" as const,
  itemCategoryId: null,
  productId: null,
  product: null,
};

const milk: Product = {
  id: "p2",
  name: "MILCH 1L",
  parentId: null,
  itemCategoryId: null,
  effectiveItemCategoryId: null,
  unit: "l",
  size: null,
  sizeUnit: null,
  notes: null,
  archived: false,
  purchaseCount: 0,
  lastPrice: null,
};

const suggestion = {
  productId: "p1",
  product: "Milk",
  score: 0.8,
  reason: "name" as const,
  matched: "Milk",
};

const params = { book: "b1", line: "l1" };

const entered = (payeeId: string | null) =>
  HtmlScene.make(ProductPicker, { line, payeeId }).pipe(
    Effect.map((scene) =>
      scene
        .shared(OpenBook, book)
        .fire(Locator.className("min-w-0"), "focusin")
        .loaded("suggestions", [suggestion]),
    ),
  );

const picks = (item: string) => PickerEvents.Updated({ value: "", item });

describe("ProductPicker", () => {
  it.effect("remembers a picked product for the store, and for lines like it", () =>
    Effect.gen(function* remembers() {
      const scene = yield* entered("s1");
      scene
        .childEmit(Picker, "product", picks("p1"))
        .expectExact(
          AssignProduct.make({
            params,
            payload: { productId: "p1", remember: true, applyToSimilar: true },
          }),
        )
        .resolve(AssignProduct, Component.noop);
    }),
  );

  it.effect("has no store to remember it for on a receipt without one", () =>
    Effect.gen(function* forgets() {
      const scene = yield* entered(null);
      scene
        .childEmit(Picker, "product", picks("p1"))
        .expectExact(
          AssignProduct.make({
            params,
            payload: { productId: "p1", remember: false, applyToSimilar: true },
          }),
        )
        .resolve(AssignProduct, Component.noop);
    }),
  );

  it.effect("says a suggestion is not this product", () =>
    Effect.gen(function* rejects() {
      const scene = yield* entered("s1");
      scene
        .childEmit(Picker, "product", picks("not:p1"))
        .expectExact(AssignProduct.make({ params, payload: { notProductId: "p1" } }))
        .resolve(AssignProduct, Component.noop);
    }),
  );

  it.effect("makes a product named after the line, and assigns it", () =>
    Effect.gen(function* makes() {
      const scene = yield* entered("s1");
      scene
        .childEmit(Picker, "product", picks("create"))
        .expectExact(
          CreateProduct.make({
            params: { book: "b1" },
            payload: { name: "MILCH 1L", unit: "l" },
          }),
        )
        .resolve(CreateProduct, milk)
        .expectExact(
          AssignProduct.make({
            params,
            payload: { productId: "p2", remember: true, applyToSimilar: true },
          }),
        )
        .resolve(AssignProduct, Component.noop);
    }),
  );
});
