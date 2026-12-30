import { layer } from "@effect/vitest";
import { Effect, Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";
import { Button } from "#button";
import { ChoicesCombobox } from "#choices-combobox";
import { DatePicker } from "#date-picker";
import { Dialog } from "#dialog";
import { Menu } from "#menu";
import { ChoicePicker } from "#picker";
import { ChoiceSelect } from "#select";

const FOOD = [
  { value: "f1", label: "Food", group: "Usual" },
  { value: "f2", label: "Bills", group: "Usual" },
  { value: "f3", label: "Bills (Flexible)", group: "Usual" },
];

const Heard = UiSchema.TaggedEnum({ Heard: { what: Schema.String }, Closed: {} });

const heard = (what: string) => Heard.Heard({ what });

const Bench = Html.component({
  name: "Bench",
  model: Schema.Struct({ log: Schema.Array(Schema.String), open: Schema.Boolean }),
  message: Heard,
}).make({
  init: () => ({ log: [], open: true }),
  update: {
    Heard: ($, { what }) => $.evolve({ log: (log) => [...log, what] }),
    Closed: ($) => $.evolve({ open: false }),
  },
  view: (h, model) =>
    h.div(
      h.output.attr("aria-label", "Heard").children(model.log.join(" | ")),
      ChoiceSelect(h, {
        props: { items: FOOD, value: "f1", label: "Kind" },
        onEmit: { Picked: ({ value }) => heard(`select ${value}`) },
      }),
      ChoicePicker(h, {
        props: { items: FOOD, value: "f1", label: "Category" },
        onEmit: { Picked: ({ value }) => heard(`picker ${value}`) },
      }),
      ChoicesCombobox(h, {
        props: { items: FOOD, value: ["f1", "f2"], label: "Categories" },
        onEmit: { Picked: ({ values }) => heard(`choices ${values.join("+")}`) },
      }),
      DatePicker(h, {
        props: { value: "2026-02-10", today: "2026-02-20", label: "Due" },
        onEmit: { Picked: ({ day }) => heard(`day ${day}`) },
      }),
      Menu(h, {
        key: "menu",
        groups: [
          {
            id: "all",
            items: [
              { value: "edit", label: "Edit…" },
              { value: "b1", label: "First book", kind: "radio", checked: true },
            ],
          },
        ],
        onPick: (value) => heard(`menu ${value}`),
        trigger: (trigger) => trigger({ element: Button(h).children("Options") }),
      }),
      Dialog(h, {
        key: "dialog",
        open: model.open,
        title: "Merge",
        description: "Two become one.",
        onClose: Heard.Closed(),
        children: [h.p("Which one?")],
      }),
    ),
});

const { role } = HtmlLocator;

const log = role("status", { name: "Heard" });

layer(TestHost.layer(), { buildPerTest: true })("the styled kit", (it) => {
  const bench = Effect.gen(function* bench() {
    const play = yield* HtmlPlay.make(Bench, {});

    yield* play.click(role("button", { name: "Close" }));

    return play;
  });

  it.effect("a dialog is named by its title and asks its owner to close", () =>
    Effect.gen(function* dialog() {
      const play = yield* HtmlPlay.make(Bench, {});

      yield* play.expect(role("dialog", { name: "Merge" })).toExist();
      yield* play.click(role("button", { name: "Close" }));
      yield* play.expect(role("dialog", { name: "Merge" })).toBeAbsent();
    }),
  );

  it.effect("a select opens by itself and reports the pick", () =>
    Effect.gen(function* select() {
      const play = yield* bench;

      yield* play.click(role("combobox", { name: "Kind" }));
      yield* play.click(role("option", { name: "Bills" }));
      yield* play.expect(log).toHaveText("select f2");
    }),
  );

  it.effect("a picker reports an exact name, and nothing for an empty one", () =>
    Effect.gen(function* picker() {
      const play = yield* bench;
      const field = role("combobox", { name: "Category" });

      yield* play.expect(field).toHaveValue("Food");
      yield* play.type(field, "bil");
      yield* play.expect(log).toHaveText("");
      yield* play.type(field, "bills");
      yield* play.expect(log).toHaveText("picker f2");
      yield* play.type(field, "");
      yield* play.expect(log).toHaveText("picker f2 | picker null");
    }),
  );

  it.effect("a menu reports the item picked", () =>
    Effect.gen(function* menu() {
      const play = yield* bench;

      yield* play.click(role("button", { name: "Options" }));
      yield* play
        .expect(role("menuitemradio", { name: "First book" }))
        .toHaveAttribute("aria-checked", "true");
      yield* play.click(role("menuitem", { name: "Edit…" }));
      yield* play.expect(log).toHaveText("menu edit");
    }),
  );

  it.effect("several choices show as chips that can be removed", () =>
    Effect.gen(function* choices() {
      const play = yield* bench;

      yield* play.click(role("button", { name: "Remove Food" }));
      yield* play.expect(log).toHaveText("choices f2");
    }),
  );

  it.effect("a day is picked from the calendar", () =>
    Effect.gen(function* day() {
      const play = yield* bench;

      yield* play.click(role("button", { name: "Choose due" }));
      yield* play.click(
        Locator.inside(role("grid", { name: "February 2026" }), Locator.text("12")),
      );
      yield* play.expect(log).toHaveText("day 2026-02-12");
    }),
  );
});
