import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { Router } from "effect/ui";
import { Story } from "effect/ui/testing";
import { OpenBook } from "#books/components/OpenBook";
import { AppRoute } from "#routes";
import { book } from "#testing/fixtures";
import { ProductRequestSchema } from "../request.ts";
import { ProductsPageMessage } from "./products-page.ts";
import { ProductsPageNoDeps } from "./ProductsPage.ts";

const at = (tab?: "changes" | "unassigned") => ({
  route: AppRoute.Products({ search: tab === undefined ? {} : { tab } }),
});

const opened = (props: ReturnType<typeof at>) =>
  Story.make(ProductsPageNoDeps, props).pipe(
    Effect.map((story) =>
      story.shared(OpenBook, book).keepPending("overview").keepPending("categories"),
    ),
  );

const products = [{ id: "p1", name: "Milk", unit: "l" as const }];

describe("ProductsPage", () => {
  it.effect("sorts by the change on the way in, and by spending on the way out", () =>
    Effect.gen(function* leaves() {
      const story = yield* opened(at("changes"));

      assert.strictEqual(story.model.sort.key, "change");
      story
        .send(ProductsPageMessage.SelectedView({ view: null }))
        .resolve(Router.Replace, "navigated");
      assert.strictEqual(story.model.sort.key, "spent");
    }),
  );

  it.effect("moved prices drop the search and the filters", () =>
    Effect.gen(function* clears() {
      const story = yield* opened(at());

      story
        .send(ProductsPageMessage.UpdatedQuery({ query: "milk" }))
        .send(ProductsPageMessage.ChangedFilters({ filters: { status: ["archived"] } }))
        .send(ProductsPageMessage.SelectedView({ view: "changes" }))
        .resolve(Router.Replace, "navigated");

      assert.strictEqual(story.model.query, "");
      assert.deepStrictEqual(story.model.filters, {});
    }),
  );

  it.effect("a check chosen twice shows everything again", () =>
    Effect.gen(function* checks() {
      const story = yield* opened(at());
      const duplicates = { status: ["duplicate"] };
      const pick = ProductsPageMessage.PickedCheckFilters({ filters: duplicates });

      story.send(pick).resolve(Router.Replace, "navigated");
      assert.deepStrictEqual(story.model.filters, duplicates);
      story.send(pick).resolve(Router.Replace, "navigated");
      assert.deepStrictEqual(story.model.filters, {});
    }),
  );

  it.effect("keeps the selection until a dialog changed it", () =>
    Effect.gen(function* selects() {
      const story = yield* opened(at());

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
