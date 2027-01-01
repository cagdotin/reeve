import { assert, layer } from "@effect/vitest";
import { Effect, Layer, Predicate, Ref, Schema } from "effect";
import { Component } from "effect/ui";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import * as operations from "#api/operations";
import { RegisterPage } from "#register/components/RegisterPage";
import { AppRoute } from "#routes";
import { Screen } from "#shell/components/Screen";
import { account, posting, registerRow, transaction } from "#testing/fixtures";
import { appOver, bareHostAt, shellProviders } from "#testing/page-setup";
import { serverAnswering } from "#testing/refusing-server";

const onComputer = Component.provide([
  { provider: Screen, props: () => ({ initialPhone: false }) },
  ...shellProviders,
]);

const Sent = Schema.Struct({
  ids: Schema.Array(Schema.String),
  confirmReconciled: Schema.optionalKey(Schema.Boolean),
});

const decodeSent = Schema.decodeSync(Schema.fromJsonString(Sent));

const reconciled = transaction("a", {
  payee: "Corner Grocer",
  postings: [posting("checking", { reconciled: true })],
});

const unlinked = {
  configured: true,
  applicationId: null,
  redirectUrl: null,
  connections: [],
  links: [],
};

const server = (sent: Ref.Ref<readonly (typeof Sent.Type)[]>) =>
  serverAnswering(({ body }, { pathname }) => {
    if (pathname.endsWith("/transactions/a")) {
      return Effect.succeed(reconciled);
    }
    if (pathname.endsWith("/bank")) {
      return Effect.succeed(unlinked);
    }
    if (pathname.endsWith("/transactions/delete") && Predicate.isTagged(body, "Uint8Array")) {
      const payload = decodeSent(new TextDecoder().decode(body.body));
      return Ref.update(sent, (all) => [...all, payload]).pipe(Effect.as({ deleted: payload.ids }));
    }
    return null;
  });

const register = (sent: Ref.Ref<readonly (typeof Sent.Type)[]>) => {
  const app = appOver(server(sent));
  return HtmlPlay.make(
    RegisterPage.pipe(
      Component.provide(
        Layer.mergeAll(
          app,
          operations.ListAccounts.toLayer(() =>
            Effect.succeed([account("checking", { name: "Checking" })]),
          ),
          operations.ListTransactions.toLayer(() =>
            Effect.succeed({
              rows: [registerRow("a", { payee: "Corner Grocer", reconciled: true })],
              total: 1,
            }),
          ),
          operations.ListCategories.toLayer(() => Effect.succeed([])),
          operations.ListPayees.toLayer(() => Effect.succeed([])),
        ),
      ),
      onComputer,
      Component.provide(app),
    ),
    { route: AppRoute.Register({ params: { account: "checking" } }) },
  );
};

const select = HtmlLocator.role("checkbox", { name: "Select" });

const remove = HtmlLocator.role("button", { name: "Delete" });

const prompt = HtmlLocator.role("alertdialog", { name: "Delete a reconciled transaction?" });

const cancel = HtmlLocator.role("button", { name: "Cancel" });

const anyway = HtmlLocator.role("button", { name: "Delete anyway" });

layer(bareHostAt("/accounts/checking"), { buildPerTest: true })(
  "deleting from the register",
  (it) => {
    it.effect("a reconciled row selected and deleted asks first, and Cancel keeps it", () =>
      Effect.gen(function* asks() {
        const sent = yield* Ref.make<readonly (typeof Sent.Type)[]>([]);
        const play = yield* register(sent);
        yield* play.click(select);
        yield* play.click(remove);
        yield* play.expect(prompt).toExist();
        yield* play.click(cancel);
        yield* play.expect(prompt).toBeAbsent();
        assert.deepStrictEqual(yield* Ref.get(sent), []);
        yield* play.click(remove);
        yield* play.expect(prompt).toExist();
        yield* play.click(anyway);
        assert.deepStrictEqual(yield* Ref.get(sent), [{ ids: ["a"], confirmReconciled: true }]);
        yield* play.expect(prompt).toBeAbsent();
      }),
    );
  },
);
