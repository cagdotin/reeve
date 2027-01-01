import { assert, layer } from "@effect/vitest";
import type { RuleOverview, Schedule } from "@reeve/contract/catalog";
import { Context, Effect, Layer, Option, Predicate, Ref } from "effect";
import { HttpClient, HttpClientResponse } from "effect/http";
import { Component, Router } from "effect/ui";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";
import * as operations from "#api/operations";
import { OpenBook } from "#books/components/OpenBook";
import { Connection } from "#connection/components/Connection";
import { Pane } from "#pane/components/Pane";
import { Preferences } from "#preferences/services/Preferences";
import { AppRoute } from "#routes";
import {
  book,
  category,
  categoryGroup,
  payee,
  registerRow,
  ruleActivity,
  ruleOverview,
} from "#testing/fixtures";
import { Notify } from "#toasts/services/Notify";
import { appLayer } from "../app-layer.ts";
import { RulesPage } from "./components/RulesPage.ts";

type Sent = readonly [string, unknown];

class Server extends Context.Service<
  Server,
  {
    readonly overview: Ref.Ref<RuleOverview>;
    readonly schedules: Ref.Ref<readonly Schedule[]>;
    readonly matching: Ref.Ref<number>;
    readonly sent: Ref.Ref<readonly Sent[]>;
  }
>()("@reeve/web/rules/rules-page.play.test/Server") {}

const server = Layer.effect(
  Server,
  Effect.gen(function* server() {
    const overview = yield* Ref.make(ruleOverview([]));
    const schedules = yield* Ref.make<readonly Schedule[]>([]);
    const matching = yield* Ref.make(1);
    const sent = yield* Ref.make<readonly Sent[]>([]);
    return { overview, schedules, matching, sent };
  }),
);

const answers = Layer.mergeAll(
  operations.RuleActivity.toLayer(
    Effect.gen(function* overview() {
      const state = yield* Server;
      return () => Ref.get(state.overview);
    }),
  ),
  operations.ListSchedules.toLayer(
    Effect.gen(function* schedules() {
      const state = yield* Server;
      return () => Ref.get(state.schedules);
    }),
  ),
  operations.ListAccounts.toLayer(() => Effect.succeed([])),
  operations.ListCategories.toLayer(() =>
    Effect.succeed([categoryGroup("Everyday", [category("Food", "Everyday")])]),
  ),
  operations.ListPayees.toLayer(() =>
    Effect.succeed([
      payee("grocer", { name: "Corner Grocer" }),
      payee("amzn", { name: "Amzn Mktp" }),
      payee("cafe", { name: "Cafe" }),
      payee("shop", { name: "Shop" }),
      payee("landlord", { name: "Landlord" }),
    ]),
  ),
  operations.ListRules.toLayer(() => Effect.succeed([])),
  operations.PreviewRule.toLayer(
    Effect.gen(function* preview() {
      const state = yield* Server;
      return ({ payload }) =>
        Ref.get(state.matching).pipe(
          Effect.map((total) => {
            const found = { rows: [registerRow("a")], total, transactions: total };
            return payload.category === undefined ? found : { ...found, recategorizes: total };
          }),
        );
    }),
  ),
  operations.TryCreateRule.toLayer(
    Effect.gen(function* create() {
      const state = yield* Server;
      return ({ payload }) =>
        Ref.update(state.sent, (all): readonly Sent[] => [...all, ["create", payload]]).pipe(
          Effect.andThen(Ref.get(state.matching)),
          Effect.map((total) => ({
            id: "made",
            stage: "default" as const,
            conditionsOp: "and" as const,
            conditions: payload.conditions,
            actions: payload.actions,
            recategorized:
              payload.recategorize === true
                ? Array.from({ length: total }, (_, index) => `t${index}`)
                : [],
            categorized: [],
          })),
        );
    }),
  ),
  operations.ApplyRules.toLayer(
    Effect.gen(function* apply() {
      const state = yield* Server;
      return ({ payload }) =>
        Ref.update(state.sent, (all): readonly Sent[] => [...all, ["apply", payload]]).pipe(
          Effect.as({ updated: [], deleted: ["t0"] }),
        );
    }),
  ),
  Notify.toLayer(
    Effect.gen(function* notify() {
      const state = yield* Server;
      return ({ title }) =>
        Ref.update(state.sent, (all): readonly Sent[] => [...all, ["toast", title]]);
    }),
  ),
);

const refusing = Layer.succeed(
  HttpClient.HttpClient,
  HttpClient.make((request) =>
    Effect.succeed(HttpClientResponse.fromWeb(request, new Response(null, { status: 502 }))),
  ),
);

const app = appLayer.pipe(Layer.provide(Preferences.layerMemory()), Layer.provide(refusing));

const Page = RulesPage.pipe(
  Component.provide(Layer.mergeAll(app, answers)),
  Component.provide([
    { provider: OpenBook, props: () => ({ book }) },
    { provider: Connection, props: () => ({ book: book.id }) },
    Pane,
  ]),
);

const services = Layer.mergeAll(
  app,
  Router.memory({ routes: AppRoute, url: AppRoute.Rules.href() }),
).pipe(Layer.provideMerge(server), Layer.provideMerge(TestHost.layer()));

const rent: Schedule = {
  id: "s1",
  name: "Rent",
  ruleId: "r1",
  nextDate: null,
  completed: false,
  postsTransaction: false,
  payeeId: "landlord",
  payee: "Landlord",
  accountId: null,
  account: null,
  amount: null,
  date: "2026-03-05",
  dateOp: "is",
  categoryId: null,
  notes: null,
  description: "2026-03-05",
  status: "due",
};

const rentRule = ruleActivity("r1", {
  schedule: { id: "s1", name: "Rent", completed: false },
  conditions: [{ field: "payee", op: "is", value: "landlord" }],
  actions: [{ op: "link-schedule", value: "s1" }],
});

const notesRule = (id: string, position: number) =>
  ruleActivity(id, {
    position,
    conditions: [{ field: "payee", op: "is", value: id }],
    actions: [{ op: "append-notes", value: "seen" }],
  });

const button = (name: string | RegExp) => HtmlLocator.role("button", { name });

const combobox = (name: string) => HtmlLocator.role("combobox", { name });

const option = (name: string) => HtmlLocator.role("option", { name });

const panelTitle = (name: string) => HtmlLocator.role("heading", { name });

const shown = Effect.fnUntraced(function* shown(
  overview: RuleOverview,
  options: {
    readonly matching?: number;
    readonly schedules?: readonly Schedule[];
    readonly route?: ReturnType<typeof AppRoute.Rules>;
  } = {},
) {
  const state = yield* Server;
  yield* Ref.set(state.overview, overview);
  yield* Ref.set(state.matching, options.matching ?? 1);
  yield* Ref.set(state.schedules, options.schedules ?? []);
  const play = yield* HtmlPlay.make(Page, { route: options.route ?? AppRoute.Rules() });
  return { play, sent: Ref.get(state.sent) };
});

layer(services, { buildPerTest: true })("the Rules page as a person uses it", (it) => {
  it.effect("Save and apply saves the action as typed, applies that rule and says how many", () =>
    Effect.gen(function* applies() {
      const { play, sent } = yield* shown(ruleOverview([]));
      yield* play.click(button("New rule"));
      yield* play.click(combobox("Value"));
      yield* play.click(option("Corner Grocer"));
      yield* play.click(combobox("Action field"));
      yield* play.click(option("Payee name"));
      yield* play.type(HtmlLocator.role("textbox", { name: "New value" }), "Grocer");
      yield* play.expect(Locator.text("1 existing transaction matches.")).toExist();
      yield* play.click(button("Save and apply"));
      assert.deepStrictEqual(yield* sent, [
        [
          "create",
          {
            stage: "default",
            conditionsOp: "and",
            conditions: [{ field: "payee", op: "is", value: "grocer" }],
            actions: [{ op: "set", field: "payee_name", value: "Grocer" }],
            recategorize: false,
          },
        ],
        ["apply", { rule: "made" }],
        ["toast", "Applied the rule to 1 transaction"],
      ]);
      yield* play.expect(panelTitle("New rule")).toBeAbsent();
    }),
  );

  it.effect("a payee worth a rule opens the editor filled in, and saving says what it set", () =>
    Effect.gen(function* suggests() {
      const { play, sent } = yield* shown(
        {
          ...ruleOverview([]),
          suggestionCount: 1,
          suggestions: [
            {
              id: "amzn",
              name: "Amzn Mktp",
              unmatched: 3,
              uncategorized: 3,
              category: null,
              categoryName: null,
              lastTransaction: "2026-03-05",
            },
          ],
        },
        { matching: 3 },
      );
      yield* play.click(button("Review"));
      yield* play.click(button("New rule for Amzn Mktp"));
      yield* play.expect(panelTitle("New rule")).toExist();
      yield* play.expect(combobox("Value")).toHaveValue("Amzn Mktp");
      yield* play.expect(Locator.text("3 existing transactions match.")).toExist();
      yield* play.click(combobox("New value"));
      yield* play.click(option("Food"));
      yield* play
        .expect(Locator.text("Saving will set Food on 3 existing transactions."))
        .toExist();
      yield* play.click(button("Save rule"));
      assert.deepStrictEqual((yield* sent).at(-1), ["toast", "Set Food on 3 transactions"]);
      yield* play.expect(panelTitle("New rule")).toBeAbsent();
    }),
  );

  it.effect("a schedule's rule keeps what the schedule owns, and cannot be deleted here", () =>
    Effect.gen(function* owned() {
      const { play } = yield* shown(ruleOverview([rentRule]), { schedules: [rent] });
      yield* play
        .expect(HtmlLocator.role("link", { name: "Belongs to the schedule Rent" }))
        .toExist();
      yield* play.click(button(/Landlord/u));
      yield* play.expect(panelTitle("Edit rule")).toExist();
      yield* play.expect(Locator.text(/belongs to the schedule Rent/u)).toExist();
      yield* play.expect(button("Remove action")).toBeAbsent();
      yield* play.expect(button("Remove condition")).toBeAbsent();
      assert.strictEqual(
        play.root.all(HtmlLocator.role("img", { name: "Set by the schedule" })).length,
        2,
        "the schedule's payee and its link are both shown as locked",
      );
      yield* play.click(button("Add condition"));
      yield* play.expect(button("Remove condition")).toExist();
      yield* play.click(button("Cancel"));
      yield* play.expect(panelTitle("Edit rule")).toBeAbsent();
      yield* play.click(button("Rule 1 options"));
      const remove = HtmlLocator.role("menuitem", { name: "Delete with its schedule" });
      yield* play.click(remove);
      yield* play.expect(HtmlLocator.role("dialog", { name: "Delete this rule?" })).toBeAbsent();
      yield* play.expect(HtmlLocator.role("menuitem", { name: "Delete…" })).toBeAbsent();
      yield* play.click(HtmlLocator.role("menuitem", { name: "View matching transactions" }));
      yield* play.expect(panelTitle("Matching transactions")).toExist();
    }),
  );

  it.effect("a payee's rules link draws only that payee's rules", () =>
    Effect.gen(function* filters() {
      const address = `/rules?payee=${encodeURIComponent(JSON.stringify(["cafe"]))}`;
      const route = Option.getOrThrow(AppRoute.parse(address));
      assert(Predicate.isTagged(route, "Rules"));
      const { play } = yield* shown(ruleOverview([notesRule("cafe", 1), notesRule("shop", 2)]), {
        route,
      });
      yield* play.expect(button(/Cafe/u)).toExist();
      yield* play.expect(button(/Shop/u)).toBeAbsent();
    }),
  );
});
