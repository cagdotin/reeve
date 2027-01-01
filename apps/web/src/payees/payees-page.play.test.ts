import { assert, layer } from "@effect/vitest";
import { Deferred, Effect, Layer, Ref, Schema } from "effect";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";
import * as operations from "#api/operations";
import { PaneDock } from "#pane/components/PaneDock";
import { AppRoute } from "#routes";
import { Screen } from "#shell/components/Screen";
import { FillSlot } from "#shell/services/FrameSlots";
import { payee, payeeActivity, payeeOverview } from "#testing/fixtures";
import { app, hostAt, shellProviders } from "#testing/page-setup";
import { PayeesPage } from "./components/PayeesPage.ts";

const onComputer = Component.provide([
  { provider: Screen, props: () => ({ initialPhone: false }) },
  ...shellProviders,
]);

const Docked = Html.component({
  name: "Docked",
  model: Schema.Null,
  message: Schema.Never,
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    h.div(
      PaneDock(h, {
        props: { initialHostWidth: 1200, initialWidth: null },
        slots: { page: PayeesPage(h, { props: { route: AppRoute.Payees() } }) },
      }),
    ),
});

const written = Effect.fnUntraced(function* written(held: Effect.Effect<unknown> = Effect.void) {
  const sent = yield* Ref.make<readonly string[]>([]);
  const record = (name: string) => Ref.update(sent, (all) => [...all, name]);
  const answers = Layer.mergeAll(
    operations.PayeeActivity.toLayer(() =>
      Effect.succeed(payeeOverview([payeeActivity("Grocer"), payeeActivity("Bakery")])),
    ),
    operations.ListPayees.toLayer(() => Effect.succeed([payee("Grocer"), payee("Bakery")])),
    operations.ListAccounts.toLayer(() => Effect.succeed([])),
    operations.ListCategories.toLayer(() => Effect.succeed([])),
    operations.ListRules.toLayer(() => Effect.succeed([])),
    operations.TryUpdatePayee.toLayer(() =>
      record("update").pipe(Effect.andThen(held), Effect.as(payee("Grocer", { name: "Bakery" }))),
    ),
    operations.TryMergePayees.toLayer(() => record("merge").pipe(Effect.as(payee("Bakery")))),
  );
  const play = yield* HtmlPlay.make(
    Docked.pipe(Component.provide(Layer.mergeAll(app, answers)), onComputer),
    {},
  );
  return { play, sent: Ref.get(sent) };
});

const button = (name: string | RegExp) => HtmlLocator.role("button", { name });

layer(hostAt("/payees"), { buildPerTest: true })("the Payees page as a person uses it", (it) => {
  it.effect("Save and continue never merges a renamed payee into another, and says why", () =>
    Effect.gen(function* refuses() {
      const { play, sent } = yield* written();
      const title = HtmlLocator.role("heading", { name: "Edit Grocer" });
      yield* play.click(button("Grocer"));
      yield* play.type(HtmlLocator.role("textbox", { name: "Name" }), "Bakery");
      yield* play.click(button("Close panel"));
      yield* play.click(button("Save and continue"));
      assert.deepStrictEqual(yield* sent, [], "neither payee is merged or renamed");
      yield* play
        .expect(HtmlLocator.role("alert"))
        .toHaveText("Merging into Bakery takes its own button in the form.");
      yield* play.expectMount(FillSlot({ slot: "pane-alerts" }));
      yield* play.expect(title).toExist();
      yield* play.expect(HtmlLocator.role("textbox", { name: "Name" })).toHaveValue("Bakery");
      yield* play.expect(HtmlLocator.role("alertdialog")).toBeAbsent();
    }),
  );

  it.effect(
    "while a save is in flight the pane says so, and its fields and its close button are disabled",
    () =>
      Effect.gen(function* holds() {
        const released = yield* Deferred.make<null>();
        const { play, sent } = yield* written(Deferred.await(released));
        const title = HtmlLocator.role("heading", { name: "Edit Grocer" });
        const description = HtmlLocator.label("Description");
        const busy = Locator.attr("aria-busy", "true");
        yield* play.click(button("Grocer"));
        yield* play.type(description, "Corner shop");
        yield* play.click(button("Save"));
        assert.deepStrictEqual(yield* sent, ["update"]);
        yield* play.expect(busy).toExist();
        yield* play.expect(Locator.attr("data-loading")).toHaveText("Save");
        yield* play.expect(Locator.attr("data-loading")).toBeDisabled();
        yield* play.expect(button("Close panel")).toBeDisabled();
        yield* play.expect(description).toBeDisabled();
        yield* play.expect(title).toExist();
        yield* Deferred.succeed(released, null);
        yield* play.expect(title).toBeAbsent();
        yield* play.expect(busy).toBeAbsent();
      }),
  );
});
