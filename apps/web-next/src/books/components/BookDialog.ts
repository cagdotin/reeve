import { Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { Dialog } from "@reeve/ui-next/dialog";
import { TextInput } from "@reeve/ui-next/input";
import { LabeledField } from "@reeve/ui-next/field";
import { ChoiceSelect } from "@reeve/ui-next/select";
import { describeFailure, FailureSchema } from "#api/failure";
import { notifyFailure } from "#toasts/services/Notify";
import { CreateBook } from "../services/CreateBook.ts";
import { SwitchBook } from "../services/SwitchBook.ts";

const TYPES = [
  { value: "envelope", label: "Envelope: budget the money you have" },
  { value: "tracking", label: "Tracking: plan income and spending" },
] as const;

const BudgetTypeSchema = Schema.Literals(["envelope", "tracking"]);

const isBudgetType = Schema.is(BudgetTypeSchema);

const BookDialogMessage = UiSchema.TaggedEnum({
  UpdatedName: { name: Schema.String },
  UpdatedCurrency: { currency: Schema.String },
  PickedBudgetType: { value: Schema.String },
  Submitted: {},
  Closed: {},
  SucceededCreateBook: { book: Schema.String },
  FailedCreateBook: FailureSchema.fields,
});

export const BookDialogEvents = UiSchema.TaggedEnum({ Closed: {} });

export const BookDialog = Html.component({
  name: "BookDialog",
  props: Schema.Struct({ open: Schema.Boolean, to: Schema.optional(Schema.String) }),
  model: Schema.Struct({
    name: Schema.String,
    currency: Schema.String,
    budgetType: BudgetTypeSchema,
  }),
  message: BookDialogMessage,
  events: BookDialogEvents,
}).make({
  init: () => ({ name: "", currency: "USD", budgetType: "envelope" as const }),
  update: {
    UpdatedName: ($, { name }) => $.evolve({ name }),
    UpdatedCurrency: ($, { currency }) => $.evolve({ currency }),
    PickedBudgetType: ($, { value }) =>
      isBudgetType(value) ? $.evolve({ budgetType: value }) : $.model,
    Submitted: ($) => {
      const name = $.model.name.trim();
      const currency = $.model.currency.trim().toUpperCase();

      return name === ""
        ? $.model
        : $.run(
            CreateBook.make({
              payload: {
                name,
                currency: currency === "" ? "USD" : currency,
                budgetType: $.model.budgetType,
              },
            }).pipe(
              Command.match({
                onSuccess: ({ id }) => BookDialogMessage.SucceededCreateBook({ book: id }),
                onFailure: (problem) =>
                  BookDialogMessage.FailedCreateBook(describeFailure(problem)),
              }),
            ),
          );
    },
    Closed: ($) => $.emit(BookDialogEvents.Closed()),
    SucceededCreateBook: ($, { book }) =>
      $.emit(BookDialogEvents.Closed()).run(SwitchBook.make({ book, to: $.props.to })),
    FailedCreateBook: ($, problem) => $.run(notifyFailure(problem)),
  },
  view: (h, model) =>
    Dialog(h, {
      key: "book",
      open: h.props.open,
      title: "New book",
      description: "A book is one budget with its own accounts, in its own file.",
      class: "max-w-md",
      panelClass: "grid gap-4",
      onClose: BookDialogMessage.Closed(),
      onSubmit: BookDialogMessage.Submitted(),
      children: [
        LabeledField(h, "Name", (id) =>
          TextInput(h, {
            id,
            value: model.name,
            autofocus: true,
            onUpdate: (name) => BookDialogMessage.UpdatedName({ name }),
          }),
        ),
        LabeledField(h, "Currency", (id) =>
          TextInput(h, {
            id,
            value: model.currency,
            onUpdate: (currency) => BookDialogMessage.UpdatedCurrency({ currency }),
          }),
        ),
        LabeledField(h, "Budget", () =>
          ChoiceSelect(h, {
            key: "budget",
            props: { items: TYPES, value: model.budgetType, label: "Budget" },
            onEmit: { Picked: ({ value }) => BookDialogMessage.PickedBudgetType({ value }) },
          }),
        ),
      ],
      footer: [
        Button(h, { variant: "ghost" }).on("click", BookDialogMessage.Closed()).children("Cancel"),
        Button(h, {
          type: "submit",
          disabled: model.name.trim() === "",
          loading: h.isRunning(CreateBook),
        }).children("Create book"),
      ],
    }),
});
