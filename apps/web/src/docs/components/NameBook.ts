import { BookSettings } from "@reeve/contract";
import { Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui/button";
import { LabeledField, TextField } from "@reeve/ui/field";
import { ChoiceSelect } from "@reeve/ui/select";
import { writeTo } from "#api/book-data";
import { whenDone } from "#api/operation";
import { UpdateBook } from "#api/operations";
import { OpenBook } from "#books/components/OpenBook";
import { bookChange, BookDraftSchema, NO_BOOK_CHANGES } from "../book-draft.ts";
import { LivePart } from "./live-part.ts";

const BUDGETS = [
  { value: "envelope", label: "Envelope: budget the money you have" },
  { value: "tracking", label: "Tracking: plan income and spending" },
] as const;

const NameBookMessage = UiSchema.TaggedEnum({
  UpdatedName: { name: Schema.String },
  UpdatedCurrency: { currency: Schema.String },
  PickedBudgetType: { budgetType: BookSettings.fields.budgetType },
  Submitted: {},
  SucceededUpdate: {},
});

export const NameBook = Html.component({
  name: "NameBook",
  model: BookDraftSchema,
  message: NameBookMessage,
  reads: { book: OpenBook },
}).make({
  init: () => NO_BOOK_CHANGES,
  update: {
    UpdatedName: ($, { name }) => $.evolve({ name }),
    UpdatedCurrency: ($, { currency }) => $.evolve({ currency }),
    PickedBudgetType: ($, { budgetType }) => $.evolve({ budgetType }),
    Submitted: ($) => {
      const change = bookChange($.reads.book.settings, $.model);
      return change === null
        ? $.model
        : $.run(
            UpdateBook.make(writeTo($.reads.book, change)).pipe(
              Command.map(whenDone(() => NameBookMessage.SucceededUpdate())),
              Command.afterRefetch("5 seconds"),
            ),
          );
    },
    SucceededUpdate: ($) => $.set(NO_BOOK_CHANGES),
  },
  view: (h, draft) => {
    const { settings } = h.reads.book;
    const unchanged = bookChange(settings, draft) === null;
    return LivePart(h, {
      title: "Your book",
      book: settings.name,
      children: h.form
        .class("grid grid-cols-[minmax(0,1fr)] gap-4")
        .attr("aria-label", "Your book")
        .on("submit", NameBookMessage.Submitted())
        .children(
          TextField(h, "Name", {
            value: draft.name ?? settings.name,
            onUpdate: (name) => NameBookMessage.UpdatedName({ name }),
          }),
          TextField(h, "Currency", {
            value: draft.currency ?? settings.currency,
            placeholder: "USD, EUR…",
            onUpdate: (currency) => NameBookMessage.UpdatedCurrency({ currency }),
          }),
          LabeledField(h, "Budget", () =>
            ChoiceSelect(h, {
              key: "budget",
              items: BUDGETS,
              value: draft.budgetType ?? settings.budgetType,
              label: "Budget",
              onPick: (budgetType) => NameBookMessage.PickedBudgetType({ budgetType }),
            }),
          ),
          h.div.children(
            Button(h, {
              type: "submit",
              disabled: unchanged,
              loading: h.isRunning(UpdateBook),
            }).children("Save"),
          ),
        ),
    });
  },
});
