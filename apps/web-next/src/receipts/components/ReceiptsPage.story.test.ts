import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { HttpApiClientError } from "effect/http-api";
import { Component } from "effect/ui";
import { Story } from "effect/ui/testing";
import { writeTo } from "#api/book-data";
import { OpenBook } from "#books/components/OpenBook";
import { AppRoute } from "#routes";
import { book } from "#testing/fixtures";
import { Notify } from "#toasts/services/Notify";
import { AutoMatch } from "../services/AutoMatch.ts";
import { ReceiptsPageMessage } from "./receipts-page.ts";
import { ReceiptsPageNoDeps } from "./ReceiptsPage.ts";

const opened = Story.make(ReceiptsPageNoDeps, { route: AppRoute.Receipts() }).pipe(
  Effect.map((story) =>
    story.shared(OpenBook, book).keepPending("overview").keepPending("receipts"),
  ),
);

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

  it.effect("says why auto-match failed", () =>
    Effect.gen(function* refuses() {
      const story = yield* opened;

      story
        .send(ReceiptsPageMessage.ClickedAutoMatch())
        .fail(AutoMatch, new HttpApiClientError.HttpApiClientError({ kind: "TransportError" }))
        .resolve(Notify, Component.noop);
    }),
  );

  it.effect("starts over at the first page when the list is narrowed", () =>
    Effect.gen(function* narrows() {
      const story = yield* opened;
      const { limit } = story.model.list;

      story.send(ReceiptsPageMessage.ClickedMore()).keepPending("receipts");
      assert.isAbove(story.model.list.limit, limit);
      story.send(ReceiptsPageMessage.UpdatedQuery({ query: "milk" })).keepPending("receipts");
      assert.strictEqual(story.model.list.limit, limit);
    }),
  );
});
