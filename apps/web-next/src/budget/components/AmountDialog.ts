import { CategoryGroup } from "@reeve/contract";
import type { Book } from "@reeve/contract";
import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { Dialog } from "@reeve/ui-next/dialog";
import { LabeledField } from "@reeve/ui-next/field";
import { TextInput } from "@reeve/ui-next/input";
import { OpenBook } from "#books/components/OpenBook";
import { money, parseMoney } from "#books/format";
import { CategorySelect } from "#categories/components/CategorySelect";
import { amountForm, AmountRequestSchema, amountWrite } from "../amounts.ts";
import type { AmountRequest } from "../amounts.ts";
import { BudgetWriteSchema } from "../writes.ts";

const AmountDialogMessage = UiSchema.TaggedEnum({
  UpdatedAmount: { text: Schema.String },
  PickedCategory: { category: Schema.NullOr(Schema.String) },
  SubmittedForm: {},
  Closed: {},
});

export const AmountDialogEvents = UiSchema.TaggedEnum({
  Closed: {},
  Answered: { write: BudgetWriteSchema },
});

const amountText = (
  request: AmountRequest,
  { typed }: { readonly typed: string | null },
  book: Book,
): string => {
  const { amount } = amountForm(request);

  return typed ?? (amount === null ? "" : money(book, amount));
};

export const AmountDialog = Html.component({
  name: "AmountDialog",
  props: Schema.Struct({
    open: Schema.Boolean,
    request: AmountRequestSchema,
    groups: Schema.Array(CategoryGroup),
  }),
  model: Schema.Struct({
    typed: Schema.NullOr(Schema.String),
    category: Schema.NullOr(Schema.String),
  }),
  message: AmountDialogMessage,
  events: AmountDialogEvents,
  reads: { book: OpenBook },
  restore: false,
}).make({
  init: () => ({ typed: null, category: null }),
  update: {
    UpdatedAmount: ($, { text }) => $.evolve({ typed: text }),
    PickedCategory: ($, { category }) => $.evolve({ category }),
    SubmittedForm: ($) => {
      const { category } = $.model;
      const amount = parseMoney($.reads.book, amountText($.props.request, $.model, $.reads.book));
      const write = amountWrite($.props.request, { amount, category });

      return write === null ? $.model : $.emit(AmountDialogEvents.Answered({ write }));
    },
    Closed: ($) => $.emit(AmountDialogEvents.Closed()),
  },
  view: (h, model) => {
    const { groups, request } = h.props;
    const { book } = h.reads;
    const text = amountText(request, model, book);
    const { amount: suggested, category, description, submit, title } = amountForm(request);
    const amount = parseMoney(book, text);

    return Dialog(h, {
      key: "amount",
      open: h.props.open,
      class: "max-w-sm",
      panelClass: "grid gap-4",
      title,
      description,
      onClose: AmountDialogMessage.Closed(),
      onSubmit: AmountDialogMessage.SubmittedForm(),
      children: [
        suggested === null
          ? null
          : LabeledField(h, "Amount", (id) =>
              TextInput(h, {
                id,
                autofocus: true,
                inputMode: "decimal",
                invalid: text !== "" && amount === null,
                value: text,
                onUpdate: (next) => AmountDialogMessage.UpdatedAmount({ text: next }),
              }),
            ),
        category === null
          ? null
          : LabeledField(h, category.label, () =>
              CategorySelect(h, {
                label: category.label,
                groups,
                toBudget: category.toBudget,
                exclude: category.exclude,
                value: model.category,
                onPick: (picked) => AmountDialogMessage.PickedCategory({ category: picked }),
              }),
            ),
      ],
      footer: [
        Button(h, { variant: "ghost" })
          .on("click", AmountDialogMessage.Closed())
          .children("Cancel"),
        Button(h, {
          type: "submit",
          disabled: amountWrite(request, { amount, category: model.category }) === null,
        }).children(submit),
      ],
    });
  },
});
