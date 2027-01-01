import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { Router } from "effect/ui";
import { Story } from "effect/ui/testing";
import { OpenBook } from "#books/components/OpenBook";
import { replaceWith } from "#navigation";
import { Pane } from "#pane/components/Pane";
import { AppRoute } from "#routes";
import { book, pane } from "#testing/fixtures";
import { ProductEditSchema, productPane, ProductRequestSchema } from "../request.ts";
import { productsAt } from "../search.ts";
import type { ProductsSearch } from "../search.ts";
import { ProductsPageMessage } from "./products-page.ts";
import { ProductsPage } from "./ProductsPage.ts";

const opened = (search: ProductsSearch = {}) =>
  Story.make(ProductsPage, { route: AppRoute.Products({ search }) }).pipe(
    Effect.map((story) =>
      story
        .shared(OpenBook, book)
        .shared(Pane, { ...pane, open: false })
        .keepPending("overview")
        .keepPending("categories"),
    ),
  );

const products = [{ id: "p1", name: "Milk", unit: "l" as const }];

describe("ProductsPage", () => {
  it.effect("moved prices drop the search and the filters", () =>
    Effect.gen(function* clears() {
      const story = yield* opened({ range: "all", status: ["archived"] });
      story
        .send(ProductsPageMessage.UpdatedQuery({ query: "milk" }))
        .send(ProductsPageMessage.SelectedView({ view: "changes" }))
        .expectExact(replaceWith(productsAt({ months: null, filters: {}, view: "changes" })))
        .resolve(Router.Replace, "navigated");
      assert.strictEqual(story.model.query, "");
    }),
  );

  it.effect("keeps its filters in the address, and the search as it was", () =>
    Effect.gen(function* narrows() {
      const story = yield* opened();
      const filters = { status: ["archived"] };
      story
        .send(ProductsPageMessage.UpdatedQuery({ query: "milk" }))
        .send(ProductsPageMessage.ChangedFilters({ filters }))
        .expectExact(replaceWith(productsAt({ months: 3, filters, view: null })))
        .resolve(Router.Replace, "navigated")
        .send(ProductsPageMessage.ChangedAddress({ tab: false }));
      assert.strictEqual(story.model.query, "milk");
      story.send(ProductsPageMessage.ChangedAddress({ tab: false }));
      assert.strictEqual(story.model.query, "");
    }),
  );

  it.effect("sorts a view its own way when it is entered or left", () =>
    Effect.gen(function* sorts() {
      const story = yield* opened({ tab: "changes" });
      story.send(ProductsPageMessage.ClickedSort({ key: "name" }));
      assert.deepStrictEqual(story.model.sort, { key: "name", descending: false });
      story.send(ProductsPageMessage.ChangedAddress({ tab: false }));
      assert.deepStrictEqual(story.model.sort, { key: "name", descending: false });
      story.send(ProductsPageMessage.ChangedAddress({ tab: true }));
      assert.isNull(story.model.sort);
    }),
  );

  it.effect("opens a new product from its address, once", () =>
    Effect.gen(function* opens() {
      const story = yield* opened({ new: "yes" });
      story
        .subscription("asked:", ProductsPageMessage.AskedNew())
        .sent(Pane, productPane.open(ProductEditSchema.Creating()))
        .expectExact(replaceWith(AppRoute.Products({ search: {} })))
        .resolve(Router.Replace, "navigated");
    }),
  );

  it.effect("keeps the selection until a dialog changed it", () =>
    Effect.gen(function* selects() {
      const story = yield* opened();
      story
        .send(ProductsPageMessage.ToggledProduct({ id: "p1" }))
        .send(
          ProductsPageMessage.Requested({
            request: ProductRequestSchema.Categorizing({ products }),
          }),
        )
        .send(ProductsPageMessage.ClosedRequest());
      assert.deepStrictEqual(story.model.chosen, ["p1"]);
      story.send(ProductsPageMessage.Categorized());
      assert.deepStrictEqual(story.model.chosen, []);
      assert.isNull(story.model.request);
    }),
  );
});
