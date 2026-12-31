import { describe, layer } from "@effect/vitest";
import { StorageError } from "@reeve/contract";
import type { SavedReportDefinition, ScheduledTransaction } from "@reeve/contract/catalog";
import { addDays, currentMonth, today } from "@reeve/contract/rules";
import { Deferred, Effect, Layer } from "effect";
import { HttpClient, HttpClientResponse } from "effect/http";
import { Component, Router } from "effect/ui";
import { HtmlMount } from "effect/ui/html";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";
import * as operations from "#api/operations";
import { OpenBook } from "#books/components/OpenBook";
import { Connection } from "#connection/components/Connection";
import { Pane } from "#pane/components/Pane";
import { Preferences } from "#preferences/services/Preferences";
import { AppRoute } from "#routes";
import {
  account,
  book,
  budgetCell,
  budgetMonth,
  budgetView,
  category,
  categoryGroup,
  dashboard,
  registerRow,
  widget,
} from "#testing/fixtures";
import { appLayer } from "../app-layer.ts";
import { HomePage } from "./components/HomePage.ts";

type Operation = "budget" | "accounts" | "schedules" | "transactions" | "netWorth" | "summary";

type Outages = Map<Operation, Effect.Effect<never, StorageError>>;

const shared = Component.provide([
  { provider: OpenBook, props: () => ({ book }) },
  { provider: Connection, props: () => ({ book: book.id }) },
  Pane,
]);

const refused = (message: string) => new StorageError({ message, cause: null });

const range = { start: "2026-01-01", end: "2026-12-31" };

const phoneBill: ScheduledTransaction = {
  id: "preview/phone",
  scheduleId: "phone",
  scheduleName: "Phone bill",
  date: addDays(today(), 5),
  accountId: "Checking",
  payeeId: null,
  payee: null,
  categoryId: null,
  notes: null,
  amount: -12_000,
  status: "upcoming",
  forceUpcoming: false,
};

const figures = {
  budget: budgetView(
    [categoryGroup("Usual", [category("Groceries", "Usual")])],
    [
      budgetMonth(currentMonth(), {
        categories: [budgetCell("Groceries", { budgeted: 30_000, spent: -4500, balance: 25_500 })],
      }),
    ],
  ),
  accounts: [account("Checking", { balance: 250_000 })],
  schedules: [phoneBill],
  transactions: { rows: [registerRow("kiosk", { payee: "Kiosk" })], total: 1 },
  netWorth: {
    ...range,
    interval: "Monthly" as const,
    points: [],
    netWorth: 250_000,
    totalChange: 0,
    lowest: null,
    highest: null,
    accounts: [],
  },
  summary: { ...range, total: 250_000, dividend: 250_000, divisor: 1 },
};

const nothing: typeof figures = {
  ...figures,
  budget: budgetView([], [budgetMonth(currentMonth())]),
  accounts: [],
  schedules: [],
  transactions: { rows: [], total: 0 },
  netWorth: { ...figures.netWorth, netWorth: 0 },
  summary: { ...range, total: 0, dividend: 0, divisor: 1 },
};

const server = (answers: typeof figures, outages: Outages) => {
  const answer = <K extends Operation>(operation: K) =>
    Effect.suspend(() => outages.get(operation) ?? Effect.succeed(answers[operation]));
  return Layer.mergeAll(
    operations.GetBudget.toLayer(() => answer("budget")),
    operations.ListAccounts.toLayer(() => answer("accounts")),
    operations.ListScheduledTransactions.toLayer(() => answer("schedules")),
    operations.ListTransactions.toLayer(() => answer("transactions")),
    operations.NetWorthReport.toLayer(() => answer("netWorth")),
    operations.SummaryReport.toLayer(() => answer("summary")),
  );
};

const unreachable = Layer.succeed(
  HttpClient.HttpClient,
  HttpClient.make((request) =>
    Effect.succeed(HttpClientResponse.fromWeb(request, new Response(null, { status: 502 }))),
  ),
);

const app = appLayer.pipe(Layer.provide(Preferences.layerMemory()), Layer.provide(unreachable));

const report = (type: "net-worth" | "summary"): SavedReportDefinition => ({
  version: 1,
  type,
  settings: {},
  scope: { accounts: { mode: "all" } },
});

const placed = (title: string | null) => ({
  version: 1 as const,
  title,
  presentation: {},
  scope: { accounts: { mode: "inherit" as const } },
});

const cards = {
  month: widget("home-insight", { id: "month" }),
  categories: widget("category-pace", { id: "categories" }),
  accounts: widget("account-balances", { id: "accounts" }),
  coming: widget("upcoming-transactions", { id: "coming" }),
  latest: widget("recent-transactions", { id: "latest" }),
  netWorth: widget("net-worth-card", {
    id: "net",
    definition: report("net-worth"),
    config: placed(null),
  }),
  summary: widget("summary-card", {
    id: "sum",
    definition: report("summary"),
    config: placed("All money"),
  }),
};

type Card = keyof typeof cards;

const titles: Readonly<Record<Card, string>> = {
  month: "This month",
  categories: "Categories",
  accounts: "Accounts",
  coming: "Coming up",
  latest: "Latest transactions",
  netWorth: "Net Worth",
  summary: "All money",
};

const shows: Readonly<Record<Card, RegExp>> = {
  month: /To budget 0\.00/u,
  categories: /Groceries15%/u,
  accounts: /CheckingBudget2,500\.00/u,
  coming: /Phone bill/u,
  latest: /Kiosk/u,
  netWorth: /2,500\.00/u,
  summary: /2,500\.00/u,
};

const reads: Readonly<Record<Card, Operation>> = {
  month: "budget",
  categories: "budget",
  accounts: "accounts",
  coming: "schedules",
  latest: "transactions",
  netWorth: "netWorth",
  summary: "summary",
};

const region = (card: Card) => HtmlLocator.role("region", { name: titles[card] });

const within = (card: Card, locator: Locator.Locator) => Locator.inside(region(card), locator);

const retry = (card: Card) => within(card, HtmlLocator.role("button", { name: "Retry" }));

const loading = (card: Card) => within(card, HtmlLocator.role("status", { name: "Loading" }));

const words = (card: Card, text: string) => within(card, Locator.text(text));

const FAILED = "This widget could not be loaded.";

const open = Effect.fnUntraced(function* open(
  shown: readonly (typeof cards)[Card][],
  { answers = figures, outages = new Map() }: { answers?: typeof figures; outages?: Outages } = {},
) {
  const page = dashboard("Money", { widgets: shown });
  const play = yield* HtmlPlay.make(
    HomePage.pipe(
      Component.provide(
        Layer.mergeAll(
          app,
          server(answers, outages),
          operations.ListDashboards.toLayer(() => Effect.succeed([page])),
        ),
      ),
      shared,
    ),
    { route: AppRoute.Home() },
  );
  yield* play.mounted(HtmlMount.Size, { width: 1200, height: 800 });
  return play;
});

const host = Layer.mergeAll(
  app,
  Preferences.layerMemory(),
  Router.memory({ routes: AppRoute, url: "/" }),
).pipe(Layer.provideMerge(TestHost.layer()));

const kinds: readonly Card[] = [
  "month",
  "categories",
  "accounts",
  "coming",
  "latest",
  "netWorth",
  "summary",
];

const emptied: readonly { readonly card: Card; readonly says: string }[] = [
  { card: "categories", says: "Nothing budgeted or spent this month yet." },
  { card: "accounts", says: "No accounts yet." },
  { card: "coming", says: "Nothing due in the next 31 days." },
  { card: "latest", says: "No transactions yet." },
];

const unavailable = [
  { availability: "unsupported", says: "This widget cannot be shown in reeve yet." },
  { availability: "missing-report", says: "The report it showed was deleted." },
  { availability: "invalid-config", says: "Its settings could not be read." },
] as const;

layer(host, { buildPerTest: true })("Home's widgets", (it) => {
  describe.each(kinds)("the %s widget", (card) => {
    const neighbour: Card = card === "accounts" ? "latest" : "accounts";

    it.effect(
      "says it is loading, then fails on its own with the reason and recovers on Retry",
      () =>
        Effect.gen(function* recovers() {
          const answered = yield* Deferred.make<never, StorageError>();
          const outages: Outages = new Map([[reads[card], Deferred.await(answered)]]);
          const play = yield* open([cards[card], cards[neighbour]], { outages });
          yield* play.expect(loading(card)).toExist();
          yield* play.expect(words(card, FAILED)).toBeAbsent();
          yield* play.expect(region(neighbour)).toHaveText(shows[neighbour]);
          yield* Deferred.fail(answered, refused("The disk is gone"));
          yield* play.expect(words(card, FAILED)).toExist();
          yield* play.expect(words(card, "The disk is gone")).toExist();
          yield* play.expect(loading(card)).toBeAbsent();
          yield* play.expect(retry(card)).toExist();
          yield* play.expect(region(neighbour)).toHaveText(shows[neighbour]);
          outages.clear();
          yield* play.click(retry(card));
          yield* play.expect(region(card)).toHaveText(shows[card]);
          yield* play.expect(words(card, FAILED)).toBeAbsent();
          yield* play.expect(words(card, "The disk is gone")).toBeAbsent();
          yield* play.expect(retry(card)).toBeAbsent();
        }),
    );
  });

  it.effect("each card fails on its own, with no empty words for schedules that failed", () =>
    Effect.gen(function* apart() {
      const outages: Outages = new Map([
        ["budget", Effect.fail(refused("The budget is unavailable"))],
        ["schedules", Effect.fail(refused("Schedules are unavailable"))],
      ]);
      const play = yield* open([cards.categories, cards.coming, cards.accounts, cards.latest], {
        outages,
      });
      yield* play.expect(words("categories", FAILED)).toExist();
      yield* play.expect(within("coming", Locator.text(/Nothing due/u))).toBeAbsent();
      yield* play.expect(words("coming", "Schedules are unavailable")).toExist();
      yield* play.expect(region("accounts")).toHaveText(shows.accounts);
      yield* play.expect(region("latest")).toHaveText(shows.latest);
      outages.delete("budget");
      yield* play.click(retry("categories"));
      yield* play.expect(region("categories")).toHaveText(shows.categories);
      yield* play.expect(words("coming", "Schedules are unavailable")).toExist();
    }),
  );

  describe.each(emptied)("an empty $card widget", ({ card, says }) => {
    it.effect("says so in its own words", () =>
      Effect.gen(function* empty() {
        const play = yield* open([cards[card]], { answers: nothing });
        yield* play.expect(words(card, says)).toExist();
        yield* play.expect(words(card, FAILED)).toBeAbsent();
        yield* play.expect(loading(card)).toBeAbsent();
      }),
    );
  });

  it.effect("an empty widget leaves the title link of the net worth beside it", () =>
    Effect.gen(function* beside() {
      const play = yield* open([cards.latest, cards.netWorth], { answers: nothing });
      yield* play.expect(words("latest", "No transactions yet.")).toExist();
      const title = within("netWorth", HtmlLocator.role("link", { name: "Net Worth" }));
      yield* play.expect(title).toHaveAttribute("href", "/reports/net-worth?widget=net");
    }),
  );

  describe.each(unavailable)("a widget that is $availability", ({ availability, says }) => {
    it.effect("says why and offers to remove it, beside one that has figures", () =>
      Effect.gen(function* why() {
        const broken = widget("net-worth-card", { id: "net", availability });
        const play = yield* open([broken, cards.latest]);
        yield* play.expect(words("netWorth", says)).toExist();
        yield* play
          .expect(within("netWorth", HtmlLocator.role("button", { name: "Remove widget" })))
          .toExist();
        yield* play.expect(region("latest")).toHaveText(shows.latest);
      }),
    );
  });
});
