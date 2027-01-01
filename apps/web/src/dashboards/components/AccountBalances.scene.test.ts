import type { Account } from "@reeve/contract";
import { NotFound } from "@reeve/contract";
import { describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { Component } from "effect/ui";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";
import { OpenBook } from "#books/components/OpenBook";
import { RefreshBook } from "#connection/services/RefreshBook";
import { book } from "#testing/fixtures";
import { AccountBalances } from "./AccountBalances.ts";

const account = (name: string, balance: number, onBudget = true): Account => ({
  id: name,
  name,
  type: "asset",
  onBudget,
  closed: false,
  sortOrder: 0,
  balance,
  cleared: balance,
  uncleared: 0,
  notes: null,
  empty: false,
});

const balances = HtmlScene.make(AccountBalances, {}).pipe(
  Effect.map((scene) => scene.shared(OpenBook, book)),
);

const row = (name: string) => HtmlLocator.role("link", { name });

describe("AccountBalances", () => {
  it.effect("adds every balance into the net worth, and links each account", () =>
    Effect.gen(function* adds() {
      const scene = yield* balances;
      scene.loaded("accounts", [account("Checking", 250_000), account("Broker", -100_050, false)]);
      scene.expect(Locator.text("1,499.50")).toExist();
      scene.expect(row("CheckingBudget2,500.00")).toHaveAttribute("href", "/accounts/Checking");
      scene.expect(row("BrokerOff budget-1,000.50")).toExist();
    }),
  );

  it.effect("says a failure on the card, and tries again when asked", () =>
    Effect.gen(function* retries() {
      const scene = yield* balances;
      scene
        .loadFailed("accounts", new NotFound({ entity: "book", id: "b1" }))
        .expect(Locator.text("No book with id b1"))
        .toExist()
        .click(HtmlLocator.role("button", { name: "Retry" }))
        .expectExact(RefreshBook)
        .resolve(RefreshBook, Component.noop);
    }),
  );
});
