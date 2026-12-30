import type { Book } from "@reeve/contract";
import { today } from "@reeve/contract/rules";
import { Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { Dialog } from "@reeve/ui-next/dialog";
import { LabeledField } from "@reeve/ui-next/field";
import { TextInput } from "@reeve/ui-next/input";
import { writeTo } from "#api/book-data";
import { describeFailure, FailureSchema } from "#api/failure";
import { OpenBook } from "#books/components/OpenBook";
import { money, parseMoney } from "#books/format";
import { goToRoute } from "#navigation";
import { AppRoute } from "#routes";
import { notifyFailure } from "#toasts/services/Notify";
import { CreateReceipt } from "../services/CreateReceipt.ts";
import { ReceiptSourceSchema } from "../source.ts";
import type { ReceiptSource } from "../source.ts";
import { StorePicker } from "./StorePicker.ts";

const NewReceiptMessage = UiSchema.TaggedEnum({
  UpdatedStore: { store: Schema.String },
  UpdatedDate: { date: Schema.String },
  UpdatedTotal: { total: Schema.String },
  Submitted: {},
  Closed: {},
  SucceededCreate: { receipt: Schema.String },
  FailedCreate: FailureSchema.fields,
});

export const NewReceiptEvents = UiSchema.TaggedEnum({ Closed: {} });

const totalText = (book: Book, source: ReceiptSource | null, typed: string | null) =>
  typed ?? (source === null ? "" : money(book, -source.amount));

export const NewReceiptDialog = Html.component({
  name: "NewReceiptDialog",
  props: Schema.Struct({ source: Schema.NullOr(ReceiptSourceSchema) }),
  model: Schema.Struct({
    store: Schema.String,
    date: Schema.String,
    typed: Schema.NullOr(Schema.String),
  }),
  message: NewReceiptMessage,
  events: NewReceiptEvents,
  reads: { book: OpenBook },
}).make({
  init: ($) => {
    const { source } = $.props;

    return {
      store: source?.payee ?? "",
      date: source?.date ?? today(),
      typed: null,
    };
  },
  update: {
    UpdatedStore: ($, { store }) => $.evolve({ store }),
    UpdatedDate: ($, { date }) => $.evolve({ date }),
    UpdatedTotal: ($, { total }) => $.evolve({ typed: total }),
    Submitted: ($) => {
      const { source } = $.props;
      const { date } = $.model;
      const store = $.model.store.trim();
      const total = parseMoney($.reads.book, totalText($.reads.book, source, $.model.typed));

      return total === null || total === 0
        ? $.model
        : $.run(
            CreateReceipt.make(
              writeTo($.reads.book, {
                date,
                total,
                ...(store !== "" && { payee: store }),
                ...(source !== null && { payments: [{ transactionId: source.transactionId }] }),
              }),
            ).pipe(
              Command.match({
                onSuccess: ({ receipt }) =>
                  NewReceiptMessage.SucceededCreate({ receipt: receipt.id }),
                onFailure: (problem) => NewReceiptMessage.FailedCreate(describeFailure(problem)),
              }),
            ),
          );
    },
    Closed: ($) => $.emit(NewReceiptEvents.Closed()),
    SucceededCreate: ($, { receipt }) =>
      $.emit(NewReceiptEvents.Closed()).run(goToRoute(AppRoute.Receipt({ params: { receipt } }))),
    FailedCreate: ($, problem) => $.run(notifyFailure(problem)),
  },
  view: (h, model) => {
    const text = totalText(h.reads.book, h.props.source, model.typed);
    const total = parseMoney(h.reads.book, text);
    const payable = total !== null && total !== 0;

    return Dialog(h, {
      key: "new-receipt",
      open: true,
      class: "max-w-md",
      panelClass: "grid gap-4",
      title: "New receipt",
      description:
        h.props.source === null
          ? "Start with the store, the day and what you paid; add the lines next."
          : "It starts from the transaction and pays it.",
      onClose: NewReceiptMessage.Closed(),
      onSubmit: NewReceiptMessage.Submitted(),
      children: [
        LabeledField(h, "Store", () =>
          StorePicker(h, {
            props: { value: model.store, autofocus: true },
            onEmit: { Updated: (event) => NewReceiptMessage.UpdatedStore({ store: event.text }) },
          }),
        ),
        h.div.class("grid grid-cols-2 gap-3").children(
          LabeledField(h, "Date", (id) =>
            TextInput(h, {
              id,
              type: "date",
              value: model.date,
              onUpdate: (date) => NewReceiptMessage.UpdatedDate({ date }),
            }),
          ),
          LabeledField(h, "Total paid", (id) =>
            TextInput(h, {
              id,
              inputMode: "decimal",
              placeholder: "0.00",
              value: text,
              invalid: text !== "" && !payable,
              onUpdate: (typed) => NewReceiptMessage.UpdatedTotal({ total: typed }),
            }),
          ),
        ),
      ],
      footer: [
        Button(h, { variant: "ghost" }).on("click", NewReceiptMessage.Closed()).children("Cancel"),
        Button(h, {
          type: "submit",
          disabled: !payable,
          loading: h.isRunning(CreateReceipt),
        }).children("Create receipt"),
      ],
    });
  },
});
