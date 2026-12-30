import { describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { Component } from "effect/ui";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";
import { FetchFromBank } from "#accounts/services/FetchFromBank";
import { OpenBook } from "#books/components/OpenBook";
import { book } from "#testing/fixtures";
import { link } from "../testing/fixtures.ts";
import { LinkRow } from "./LinkRow.ts";

const row = (fields: Partial<typeof link> = {}) =>
  HtmlScene.make(LinkRow, { link: { ...link, ...fields } }).pipe(
    Effect.map((scene) => scene.shared(OpenBook, book)),
  );

const says = (text: string) => Locator.text(text);

describe("a linked account", () => {
  it.effect("shows the bank's balance beside the cleared one, and what is between them", () =>
    Effect.gen(function* compares() {
      const off = yield* row();
      const even = yield* row({ cleared: link.bankBalance ?? 0 });

      off.expect(says("(1.00 off the bank)")).toExist();
      even.expect(says("Bank says 986.50, cleared here 986.50")).toExist();
      even.expect(says("off the bank")).toBeAbsent();
    }),
  );

  it.effect("says what is wrong with its last fetch", () =>
    Effect.gen(function* warns() {
      const ended = yield* row({ status: "reauth_required" });
      const waiting = yield* row({ status: "rate_limited", statusMessage: "Four fetches today" });

      ended.expect(says("The consent at Erste Bank has ended")).toExist();
      waiting.expect(says("Four fetches today")).toExist();
    }),
  );

  it.effect("fetches its own account, never past the bank's limit", () =>
    Effect.gen(function* fetches() {
      const scene = yield* row();

      scene
        .click(HtmlLocator.role("button", { name: "Fetch Everyday" }))
        .expectExact(FetchFromBank.make({ book: "b1", account: "a1", force: false }))
        .expect(HtmlLocator.role("button", { name: "Fetch Everyday" }))
        .toBeDisabled()
        .resolve(FetchFromBank, Component.noop);
    }),
  );
});
