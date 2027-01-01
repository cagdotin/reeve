import { layer } from "@effect/vitest";
import { Effect, Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { TestHost } from "effect/ui/testing";
import { Button } from "#button";
import { ChoicesCombobox } from "#choices-combobox";
import { Dialog } from "#dialog";
import { Menu } from "#menu";
import { ChoicePicker, Picker } from "#picker";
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
        items: FOOD,
        value: "f1",
        label: "Kind",
        onPick: (value) => heard(`select ${value}`),
      }),
      ChoicePicker(h, {
        props: { items: FOOD, value: "f1", label: "Category" },
        onEmit: { Picked: ({ value }) => heard(`picker ${value}`) },
      }),
      ChoicePicker(h, {
        key: "cell",
        props: {
          items: FOOD,
          value: "f1",
          label: "Line category",
          cell: true,
          none: "From the item category",
        },
        onEmit: { Picked: ({ value }) => heard(`cell ${value}`) },
      }),
      Picker(h, {
        key: "rows",
        props: {
          label: "Product",
          value: "",
          found: true,
          items: [
            { value: "p1", label: "Milk", row: 0 },
            { value: "not:p1", label: "Not Milk", row: 0, iconOnly: true, stays: true },
          ],
        },
        onEmit: { Updated: ({ item }) => heard(`row ${item}`) },
      }),
      ChoicesCombobox(h, {
        props: { items: FOOD, value: ["f1", "f2"], label: "Categories" },
        onEmit: { Picked: ({ values }) => heard(`choices ${values.join("+")}`) },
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
        leave: "Done",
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

  it.effect("a dialog with no footer of its own still has the way out it names", () =>
    Effect.gen(function* leaves() {
      const play = yield* HtmlPlay.make(Bench, {});
      yield* play.click(role("button", { name: "Done" }));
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

  it.effect("a cell changes nothing while typing, only once it is left on an exact name", () =>
    Effect.gen(function* cell() {
      const play = yield* bench;
      const field = role("combobox", { name: "Line category" });
      yield* play.click(field);
      yield* play.type(field, "bills");
      yield* play.expect(log).toHaveText("");
      yield* play.blur(field);
      yield* play.expect(log).toHaveText("cell f2");
      yield* play.focus(field);
      yield* play.type(field, "bil");
      yield* play.blur(field);
      yield* play.expect(log).toHaveText("cell f2");
    }),
  );

  it.effect("a cell offers a way back to nothing of its own", () =>
    Effect.gen(function* none() {
      const play = yield* bench;
      yield* play.click(role("combobox", { name: "Line category" }));
      yield* play.click(role("option", { name: "From the item category" }));
      yield* play.expect(log).toHaveText("cell null");
    }),
  );

  it.effect("a row holds a second choice, which leaves the list open", () =>
    Effect.gen(function* rows() {
      const play = yield* bench;
      yield* play.click(role("combobox", { name: "Product" }));
      yield* play.click(role("gridcell", { name: "Not Milk" }));
      yield* play.expect(log).toHaveText("row not:p1");
      yield* play.click(role("gridcell", { name: "Milk" }));
      yield* play.expect(log).toHaveText("row not:p1 | row p1");
      yield* play.expect(role("gridcell", { name: "Milk" })).toBeAbsent();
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
});
