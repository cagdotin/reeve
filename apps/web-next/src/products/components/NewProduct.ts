import { ReceiptUnit } from "@reeve/contract/catalog";
import { isUnit, UNITS } from "@reeve/contract/receipts";
import { Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { Dialog } from "@reeve/ui-next/dialog";
import { LabeledField } from "@reeve/ui-next/field";
import { TextInput } from "@reeve/ui-next/input";
import { ChoiceSelect } from "@reeve/ui-next/select";
import { writeTo } from "#api/book-data";
import { describeFailure, FailureSchema } from "#api/failure";
import { OpenBook } from "#books/components/OpenBook";
import { goToRoute } from "#navigation";
import { UNIT_LABELS } from "#receipts/measures";
import { AppRoute } from "#routes";
import { notifyFailure } from "#toasts/services/Notify";
import { CreateProduct } from "../services/CreateProduct.ts";

export const UNIT_ITEMS = UNITS.map((unit) => ({ value: unit, label: UNIT_LABELS[unit] }));

const NewProductMessage = UiSchema.TaggedEnum({
  UpdatedName: { name: Schema.String },
  PickedUnit: { value: Schema.String },
  Submitted: {},
  Closed: {},
  SucceededCreate: { product: Schema.String },
  FailedCreate: FailureSchema.fields,
});

export const NewProductEvents = UiSchema.TaggedEnum({ Closed: {} });

export const NewProductDialog = Html.component({
  name: "NewProductDialog",
  model: Schema.Struct({ name: Schema.String, unit: ReceiptUnit }),
  message: NewProductMessage,
  events: NewProductEvents,
  reads: { book: OpenBook },
}).make({
  init: () => ({ name: "", unit: "piece" as const }),
  update: {
    UpdatedName: ($, { name }) => $.evolve({ name }),
    PickedUnit: ($, { value }) => (isUnit(value) ? $.evolve({ unit: value }) : $.model),
    Submitted: ($) => {
      const name = $.model.name.trim();

      return name === ""
        ? $.model
        : $.run(
            CreateProduct.make(writeTo($.reads.book, { name, unit: $.model.unit })).pipe(
              Command.match({
                onSuccess: ({ id }) => NewProductMessage.SucceededCreate({ product: id }),
                onFailure: (problem) => NewProductMessage.FailedCreate(describeFailure(problem)),
              }),
            ),
          );
    },
    Closed: ($) => $.emit(NewProductEvents.Closed()),
    SucceededCreate: ($, { product }) =>
      $.emit(NewProductEvents.Closed()).run(goToRoute(AppRoute.Product({ params: { product } }))),
    FailedCreate: ($, problem) => $.run(notifyFailure(problem)),
  },
  view: (h, { name, unit }) =>
    Dialog(h, {
      key: "new-product",
      open: true,
      class: "max-w-sm",
      panelClass: "grid gap-4",
      title: "New product",
      onClose: NewProductMessage.Closed(),
      onSubmit: NewProductMessage.Submitted(),
      children: [
        LabeledField(h, "Name", (id) =>
          TextInput(h, {
            id,
            autofocus: true,
            value: name,
            onUpdate: (text) => NewProductMessage.UpdatedName({ name: text }),
          }),
        ),
        LabeledField(h, "Compare prices per", () =>
          ChoiceSelect(h, {
            props: { items: UNIT_ITEMS, value: unit, label: "Compare prices per" },
            onEmit: { Picked: ({ value }) => NewProductMessage.PickedUnit({ value }) },
          }),
        ),
      ],
      footer: [
        Button(h, { variant: "ghost" }).on("click", NewProductMessage.Closed()).children("Cancel"),
        Button(h, {
          type: "submit",
          disabled: name.trim() === "",
          loading: h.isRunning(CreateProduct),
        }).children("Create product"),
      ],
    }),
});
