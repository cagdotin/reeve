import { assert, layer } from "@effect/vitest";
import type { ScheduleActivity } from "@reeve/contract/catalog";
import { Context, Effect, Layer, Ref } from "effect";
import { Component, Router } from "effect/ui";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";
import { Toaster } from "@reeve/ui/toasts";
import {
  CompleteSchedule,
  DeleteSchedule,
  FindSchedules,
  ListAccounts,
  ListCategories,
  PostSchedule,
  PreviewRecurrence,
  RestoreSchedule,
  ScheduleActivity as ScheduleActivityQuery,
  SkipScheduleDate,
  TryCreateSchedule,
  TryUpdateSchedule,
} from "#api/operations";
import { OpenBook } from "#books/components/OpenBook";
import { Connection } from "#connection/components/Connection";
import { RefreshBook } from "#connection/services/RefreshBook";
import { Host } from "#host/services/Host";
import { Pane } from "#pane/components/Pane";
import { AppRoute } from "#routes";
import { FrameSlots } from "#shell/services/FrameSlots";
import { book, idOf, scheduleActivity } from "#testing/fixtures";
import { refusingServer } from "#testing/refusing-server";
import { DismissedKeys } from "../queries/DismissedKeys.ts";
import { Dismissed } from "../services/Dismissed.ts";
import { SaveDismissed } from "../services/SaveDismissed.ts";
import { SchedulesPageNoDeps } from "./SchedulesPage.ts";

class Server extends Context.Service<
  Server,
  {
    readonly schedules: Ref.Ref<readonly ScheduleActivity[]>;
    readonly sent: Ref.Ref<readonly (readonly [string, string])[]>;
  }
>()("@reeve/web/schedules/components/SchedulesPage.play.test/Server") {}

const server = Layer.effect(
  Server,
  Effect.gen(function* server() {
    const schedules = yield* Ref.make<readonly ScheduleActivity[]>([]);
    const sent = yield* Ref.make<readonly (readonly [string, string])[]>([]);
    return { schedules, sent };
  }),
);

const overview = ScheduleActivityQuery.toLayer(
  Effect.gen(function* overview() {
    const { schedules } = yield* Server;
    return () =>
      Ref.get(schedules).pipe(
        Effect.map((rows) => ({
          today: "2026-11-02",
          until: "2027-02-01",
          schedules: rows,
          noAccount: 0,
          months: [],
        })),
      );
  }),
);

const deleting = DeleteSchedule.toLayer(
  Effect.gen(function* deleting() {
    const { schedules, sent } = yield* Server;
    return ({ params }) =>
      Ref.update(sent, (all) => [...all, ["delete", `${params.book}/${params.id}`] as const]).pipe(
        Effect.andThen(Ref.update(schedules, (rows) => rows.filter(({ id }) => id !== params.id))),
        Effect.as({ deleted: params.id }),
      );
  }),
);

const answering = Effect.fnUntraced(function* answered(operation: string) {
  const { sent } = yield* Server;
  return ({ params }: { readonly params: { readonly book: string; readonly id: string } }) =>
    Ref.update(sent, (all) => [...all, [operation, `${params.book}/${params.id}`] as const]).pipe(
      Effect.as(scheduleActivity(params.id)),
    );
});

const rowActions = Layer.mergeAll(
  RestoreSchedule.toLayer(answering("restore")),
  CompleteSchedule.toLayer(answering("complete")),
  SkipScheduleDate.toLayer(answering("skip")),
);

const found = FindSchedules.toLayer(Effect.succeed(() => Effect.succeed([])));

const accounts = ListAccounts.toLayer(Effect.succeed(() => Effect.succeed([])));

const nothingHidden = Layer.succeed(Dismissed, {
  read: Effect.fn("Dismissed.read")(() => Effect.succeed([])),
  write: Effect.fn("Dismissed.write")(() => Effect.void),
});

const Page = SchedulesPageNoDeps.pipe(
  Component.provide([
    { provider: OpenBook, props: () => ({ book }) },
    { provider: Connection, props: () => ({ book: book.id }) },
    Pane,
    RefreshBook.layer,
  ]),
);

const unused = Layer.mergeAll(
  ListCategories.layer,
  PostSchedule.layer,
  PreviewRecurrence.layer,
  TryCreateSchedule.layer,
  TryUpdateSchedule.layer,
).pipe(Layer.provide(Layer.merge(refusingServer, Toaster.layer)));

const services = Layer.mergeAll(
  overview,
  found,
  accounts,
  deleting,
  rowActions,
  unused,
  DismissedKeys.layer,
  SaveDismissed.layer,
  FrameSlots.layer,
  Host.layerNone,
  Router.memory({ routes: AppRoute, url: AppRoute.Schedules.href() }),
).pipe(
  Layer.provide(nothingHidden),
  Layer.provideMerge(server),
  Layer.provideMerge(refusingServer),
  Layer.provideMerge(TestHost.layer()),
);

const carTax = scheduleActivity("Car tax", {
  status: "missed",
  nextDate: "2026-10-29",
  payee: null,
  payeeId: null,
  expected: -18_500,
});

const rent = scheduleActivity("Rent", {
  date: { start: "2026-11-05", frequency: "monthly", interval: 1 },
  status: "upcoming",
  nextDate: "2026-11-05",
  expected: -120_000,
  linkedTransactions: 1,
});

const gym = scheduleActivity("Gym", {
  status: "upcoming",
  nextDate: "2026-11-05",
  payee: "Gym Club",
  payeeId: "gym",
});

const magazine = scheduleActivity("Old magazine", { status: "completed", completed: true });

const button = (name: string) => HtmlLocator.role("button", { name });

const dialog = HtmlLocator.role("dialog", { name: "Delete Rent?" });

const shown = Effect.fnUntraced(function* shown(...rows: readonly ScheduleActivity[]) {
  const { schedules, sent } = yield* Server;
  yield* Ref.set(schedules, rows);
  const play = yield* HtmlPlay.make(Page, { route: AppRoute.Schedules() });
  const names = () =>
    play.root
      .all(HtmlLocator.role("button", { name: /^(?:Car tax|Rent)$/u }))
      .map((node) => Locator.textOf(node));
  return { play, names, sent: Ref.get(sent) };
});

layer(services, { buildPerTest: true })("the Schedules page as a person uses it", (it) => {
  it.effect("a check draws only the schedules it counts, and clicking it again clears", () =>
    Effect.gen(function* checks() {
      const { play } = yield* shown(carTax, rent);
      const check = button("1 missed");
      yield* play.click(check);
      yield* play.expect(button("Rent")).toBeAbsent();
      yield* play.expect(button("Car tax")).toExist();
      yield* play.click(check);
      yield* play.expect(button("Rent")).toExist();
    }),
  );

  it.effect("a sortable header replaces the urgency groups, and a third click restores them", () =>
    Effect.gen(function* sorts() {
      const { names, play } = yield* shown(carTax, rent);
      const group = Locator.text("Upcoming");
      const header = button("Sort by Expected amount");
      yield* play.expect(group).toExist();
      yield* play.click(header);
      yield* play.expect(group).toBeAbsent();
      assert.deepStrictEqual(names(), ["Rent", "Car tax"], "the first click sorts descending");
      yield* play.click(header);
      assert.deepStrictEqual(names(), ["Car tax", "Rent"], "the second click sorts ascending");
      yield* play.click(header);
      yield* play.expect(group).toExist();
    }),
  );

  it.effect("the Filter menu narrows to one payee and counts what is left", () =>
    Effect.gen(function* narrows() {
      const { play } = yield* shown(rent, gym);
      yield* play.expect(Locator.text("2 of 2")).toExist();
      yield* play.click(HtmlLocator.role("button", { name: /^Filter/u }));
      yield* play.type(HtmlLocator.label("Search filters"), "Gym Club");
      yield* play.click(HtmlLocator.role("checkbox", { name: /Gym Club/u }));
      yield* play.expect(button("Rent")).toBeAbsent();
      yield* play.expect(button("Gym")).toExist();
      yield* play.expect(Locator.text("1 of 2")).toExist();
    }),
  );

  it.effect("a completed schedule waits behind the status filter, and its menu restores it", () =>
    Effect.gen(function* restores() {
      const { play, sent } = yield* shown(rent, magazine);
      yield* play.expect(button("Rent")).toExist();
      yield* play.expect(button("Old magazine")).toBeAbsent();
      yield* play.click(HtmlLocator.role("button", { name: /^Filter/u }));
      yield* play.click(HtmlLocator.role("checkbox", { name: /Completed/u }));
      yield* play.expect(button("Old magazine")).toExist();
      yield* play.click(button("Old magazine options"));
      yield* play.click(HtmlLocator.role("menuitem", { name: "Restore" }));
      assert.deepStrictEqual(yield* sent, [["restore", `b1/${idOf("Old magazine")}`]]);
    }),
  );

  for (const [item, operation] of [
    ["Skip next date", "skip"],
    ["Complete", "complete"],
  ] as const) {
    it.effect(`"${item}" in a row's menu changes that schedule`, () =>
      Effect.gen(function* changes() {
        const { play, sent } = yield* shown(rent, gym);
        yield* play.click(button("Rent options"));
        yield* play.click(HtmlLocator.role("menuitem", { name: item }));
        assert.deepStrictEqual(yield* sent, [[operation, `b1/${idOf("Rent")}`]]);
      }),
    );
  }

  it.effect("Delete… asks first and says what stays, and Cancel deletes nothing", () =>
    Effect.gen(function* asks() {
      const { play, sent } = yield* shown(rent);
      yield* play.click(button("Rent options"));
      yield* play.click(HtmlLocator.role("menuitem", { name: "Delete…" }));
      assert.deepStrictEqual(yield* sent, [], "nothing is deleted before the answer");
      yield* play.expect(dialog).toExist();
      yield* play.expect(Locator.text(/1 linked transaction stay/u)).toExist();
      yield* play.click(button("Cancel"));
      yield* play.expect(dialog).toBeAbsent();
      yield* play.expect(button("Rent")).toExist();
      assert.deepStrictEqual(yield* sent, [], "Cancel deletes nothing");
    }),
  );

  it.effect("Delete in the dialog deletes that schedule, and its row leaves", () =>
    Effect.gen(function* deletes() {
      const { play, sent } = yield* shown(rent, gym);
      yield* play.click(button("Rent options"));
      yield* play.click(HtmlLocator.role("menuitem", { name: "Delete…" }));
      yield* play.click(button("Delete"));
      assert.deepStrictEqual(yield* sent, [["delete", `b1/${idOf("Rent")}`]]);
      yield* play.expect(dialog).toBeAbsent();
      yield* play.expect(button("Rent")).toBeAbsent();
      yield* play.expect(button("Gym")).toExist();
    }),
  );
});
