import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { Component, Router } from "effect/ui";
import { Story } from "effect/ui/testing";
import { writeTo } from "#api/book-data";
import { AutoMatch } from "#api/operations";
import { OpenBook } from "#books/components/OpenBook";
import { replaceWith } from "#navigation";
import { Pane } from "#pane/components/Pane";
import { AppRoute } from "#routes";
import { book, pane } from "#testing/fixtures";
import { Notify } from "#toasts/services/Notify";
import { OPENING, toggleStage } from "../list.ts";
import { receiptPane, ReceiptRequestSchema } from "../request.ts";
import { receiptsAt } from "../search.ts";
import type { ReceiptsSearch } from "../search.ts";
import { ReceiptsPageMessage } from "./receipts-page.ts";
import { ReceiptsPage } from "./ReceiptsPage.ts";

const openedAt = (search: ReceiptsSearch) =>
  Story.make(ReceiptsPage, { route: AppRoute.Receipts({ search }) }).pipe(
    Effect.map((story) =>
      story
        .shared(OpenBook, book)
        .shared(Pane, { ...pane, open: false })
        .keepPending("overview")
        .keepPending("receipts"),
    ),
  );

const opened = openedAt({});

describe("ReceiptsPage", () => {
  it.effect("says how many receipts auto-match linked and why others stayed", () =>
    Effect.gen(function* matches() {
      const story = yield* opened;
      story
        .send(ReceiptsPageMessage.ClickedAutoMatch())
        .expectExact(AutoMatch.make(writeTo(book, {})))
        .resolve(AutoMatch, { linked: [], ambiguous: [], unmatched: [] })
        .expectExact(
          Notify.make({
            type: "info",
            title: "Linked 0 receipts",
            description: "0 ambiguous, 0 without a sure match",
          }),
        )
        .resolve(Notify, Component.noop);
    }),
  );

  it.effect("starts over at the first page when the list is narrowed", () =>
    Effect.gen(function* narrows() {
      const story = yield* opened;
      const { limit } = story.model;
      story.send(ReceiptsPageMessage.ClickedMore()).keepPending("receipts");
      assert.isAbove(story.model.limit, limit);
      story.send(ReceiptsPageMessage.UpdatedQuery({ query: "milk" })).keepPending("receipts");
      assert.strictEqual(story.model.limit, limit);
    }),
  );

  it.effect("keeps its filters in the address, and the search as it was", () =>
    Effect.gen(function* narrows() {
      const story = yield* opened;
      const narrowed = receiptsAt(toggleStage(OPENING, "match"));
      story
        .send(ReceiptsPageMessage.UpdatedQuery({ query: "milk" }))
        .keepPending("receipts")
        .send(ReceiptsPageMessage.ClickedStage({ stage: "match" }))
        .expectExact(replaceWith(narrowed))
        .resolve(Router.Replace, "navigated")
        .send(ReceiptsPageMessage.ChangedAddress());
      assert.strictEqual(story.model.query, "milk");
    }),
  );

  it.effect("shows all a link leads to, whatever was searched for", () =>
    Effect.gen(function* follows() {
      const story = yield* opened;
      story
        .send(ReceiptsPageMessage.UpdatedQuery({ query: "milk" }))
        .keepPending("receipts")
        .send(ReceiptsPageMessage.ChangedAddress())
        .keepPending("receipts");
      assert.strictEqual(story.model.query, "");
    }),
  );

  it.effect("opens a new receipt from its address, once", () =>
    Effect.gen(function* opens() {
      const story = yield* openedAt({ new: "yes", stage: "match" });
      story
        .subscription("asked:", ReceiptsPageMessage.AskedNew())
        .sent(Pane, receiptPane.open(ReceiptRequestSchema.Creating()))
        .expectExact(replaceWith(AppRoute.Receipts({ search: { stage: "match" } })))
        .resolve(Router.Replace, "navigated");
    }),
  );
});
