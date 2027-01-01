import { assert, layer } from "@effect/vitest";
import { Effect, Layer, Ref, Schema } from "effect";
import { HttpClientError } from "effect/http";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";
import * as operations from "#api/operations";
import { AppRoute } from "#routes";
import { RulesPage } from "#rules/components/RulesPage";
import { ruleActivity, ruleOverview } from "#testing/fixtures";
import { appOver, bareHostAt, inShell } from "#testing/page-setup";
import { serverAnswering } from "#testing/refusing-server";
import { ConnectionAlert } from "./components/ConnectionAlert.ts";

const rule = (id: string, position: number) =>
  ruleActivity(id, { position, actions: [{ op: "set", field: "notes", value: `${id} rule` }] });

const overview = ruleOverview([rule("kept", 1), rule("doomed", 2)]);

const server = (asked: Ref.Ref<number>) =>
  serverAnswering((request, { pathname }) => {
    const unreachable = Effect.fail(
      new HttpClientError.HttpClientError({
        reason: new HttpClientError.TransportError({ request }),
      }),
    );
    if (pathname.endsWith("/rules/delete")) {
      return Effect.succeed({ deleted: ["doomed"] });
    }
    if (pathname.endsWith("/rules/activity")) {
      return Ref.getAndUpdate(asked, (count) => count + 1).pipe(
        Effect.flatMap((before) => (before === 0 ? Effect.succeed(overview) : unreachable)),
      );
    }
    return unreachable;
  });

const Harness = Html.component({ name: "Shown", model: Schema.Null, message: Schema.Never }).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => h.div(ConnectionAlert(h, {}), RulesPage(h, { props: { route: AppRoute.Rules() } })),
});

const shown = (asked: Ref.Ref<number>) => {
  const app = appOver(server(asked));
  return HtmlPlay.make(
    Harness.pipe(
      Component.provide(
        Layer.mergeAll(
          app,
          operations.ListSchedules.toLayer(() => Effect.succeed([])),
          operations.ListAccounts.toLayer(() => Effect.succeed([])),
          operations.ListCategories.toLayer(() => Effect.succeed([])),
          operations.ListPayees.toLayer(() => Effect.succeed([])),
        ),
      ),
      inShell,
      Component.provide(app),
    ),
    {},
  );
};

const reconnecting = Locator.text("Reconnecting…");

layer(bareHostAt("/rules"), { buildPerTest: true })(
  "a refresh while the connection is down",
  (it) => {
    it.effect("keeps the rows and leaves the connection's strip as the only word on it", () =>
      Effect.gen(function* refreshes() {
        const asked = yield* Ref.make(0);
        const play = yield* shown(asked);
        const main = HtmlLocator.role("main");
        yield* play.expect(main).toHaveText(/kept rule/u);
        yield* play.expect(reconnecting).toExist();
        yield* play.click(HtmlLocator.role("button", { name: "Rule 2 options" }));
        yield* play.click(HtmlLocator.role("menuitem", { name: "Delete…" }));
        yield* play.click(HtmlLocator.role("button", { name: "Delete" }));
        assert.isAtLeast(yield* Ref.get(asked), 2, "the page asked for its rules again");
        yield* play.expect(main).toHaveText(/kept rule/u);
        yield* play.expect(reconnecting).toExist();
        yield* play.expect(Locator.text("This could not be refreshed")).toBeAbsent();
        yield* play.expect(HtmlLocator.role("alert")).toBeAbsent();
      }),
    );
  },
);
