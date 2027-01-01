import { describe, it } from "@effect/vitest";
import type { Product } from "@reeve/contract/catalog";
import { Effect } from "effect";
import { HttpApiClientError } from "effect/http-api";
import { Router } from "effect/ui";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { TryCreateProduct, TryUpdateProduct } from "#api/operations";
import { OpenBook } from "#books/components/OpenBook";
import { goToRoute } from "#navigation";
import { Pane, PaneMessage } from "#pane/components/Pane";
import { AppRoute } from "#routes";
import { book, pane } from "#testing/fixtures";
import { ProductEditor } from "./ProductEditor.ts";

const milk: Product = {
  id: "p1",
  name: "Milk",
  parentId: null,
  itemCategoryId: null,
  effectiveItemCategoryId: null,
  unit: "l",
  size: 1,
  sizeUnit: "l",
  notes: null,
  archived: false,
  purchaseCount: 0,
  lastPrice: null,
};

const field = (name: string) => HtmlLocator.role("textbox", { name });

const button = (name: string) => HtmlLocator.role("button", { name });

const editing = (product: Product | null) =>
  HtmlScene.make(ProductEditor, { product, categories: [] }).pipe(
    Effect.map((scene) =>
      scene
        .shared(OpenBook, book)
        .loaded("others", { products: [milk], total: 1 })
        .shared(Pane, pane),
    ),
  );

describe("ProductEditor", () => {
  it.effect("saves only what changed, in one go", () =>
    Effect.gen(function* saves() {
      const scene = yield* editing(milk);
      scene
        .type(field("Name"), "Whole milk")
        .type(field("Notes"), "The blue carton")
        .click(button("Save"))
        .sent(Pane, PaneMessage.StartedSave())
        .expectExact(
          TryUpdateProduct.make({
            params: { book: "b1", id: "p1" },
            payload: { name: "Whole milk", notes: "The blue carton" },
          }),
        )
        .resolve(TryUpdateProduct, { ...milk, name: "Whole milk", aliases: [] })
        .sent(Pane, PaneMessage.SucceededSave());
    }),
  );

  it.effect("makes a product and opens it, and a failure goes to the pane", () =>
    Effect.gen(function* makes() {
      const scene = yield* editing(null);
      scene
        .expect(button("Create product"))
        .toBeDisabled()
        .type(field("Name"), "Saffron")
        .click(button("Create product"))
        .sent(Pane, PaneMessage.StartedSave())
        .fail(
          TryCreateProduct,
          new HttpApiClientError.HttpApiClientError({ kind: "TransportError" }),
        )
        .sent(Pane, PaneMessage.FailedSave({ message: "Can't reach reeve" }))
        .click(button("Create product"))
        .sent(Pane, PaneMessage.StartedSave())
        .resolve(TryCreateProduct, { ...milk, id: "p2", name: "Saffron" })
        .sent(Pane, PaneMessage.SucceededSave())
        .expectExact(goToRoute(AppRoute.Product({ params: { product: "p2" } })))
        .resolve(Router.Push, "navigated");
    }),
  );
});
