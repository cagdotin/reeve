import { Receipt } from "@reeve/contract/catalog";
import { Schema } from "effect";
import { constUndefined } from "effect/Function";
import { Command, UiSchema } from "effect/ui";
import type { View } from "effect/ui";
import { Html } from "effect/ui/html";
import { cn } from "@reeve/ui-next/cn";
import { TextInput } from "@reeve/ui-next/input";
import { FailureSchema } from "#api/failure";
import { reported } from "#api/reported";
import { AmountInput } from "#books/components/AmountInput";
import { OpenBook } from "#books/components/OpenBook";
import { CellInput } from "#components/CellInput";
import { notifyFailure } from "#toasts/services/Notify";
import { textOrNull } from "../measures.ts";
import { UpdateReceipt } from "../services/UpdateReceipt.ts";
import { StorePicker } from "./StorePicker.ts";

const ReceiptHeaderMessage = UiSchema.TaggedEnum({
  UpdatedStore: { store: Schema.String, listed: Schema.Boolean },
  LeftStore: {},
  PickedDate: { date: Schema.String },
  UpdatedTime: { time: Schema.String },
  LeftTime: {},
  CommittedTotal: { total: Schema.Finite },
  CommittedNotes: { text: Schema.String },
  FailedWrite: FailureSchema.fields,
});

const Labelled = <M, R>(
  h: Html.H<M>,
  label: string,
  control: View.Content<M, R>,
  className?: string,
) =>
  h.div
    .class(cn("grid min-w-0 gap-1", className))
    .children(h.span.class("text-xs text-muted-foreground").children(label), control);

export const ReceiptHeader = Html.component({
  name: "ReceiptHeader",
  props: Schema.Struct({ receipt: Receipt }),
  model: Schema.Struct({
    store: Schema.NullOr(Schema.String),
    time: Schema.NullOr(Schema.String),
  }),
  message: ReceiptHeaderMessage,
  reads: { book: OpenBook },
}).make({
  init: () => ({ store: null, time: null }),
  update: ($, message) => {
    const { receipt } = $.props;

    const change = (payload: {
      readonly payee?: string | null;
      readonly date?: string;
      readonly time?: string | null;
      readonly total?: number;
      readonly notes?: string | null;
    }) =>
      UpdateReceipt.make({ params: { book: $.reads.book.id, id: receipt.id }, payload }).pipe(
        Command.match(reported(ReceiptHeaderMessage.FailedWrite)),
      );

    const saveStore = (store: string) => {
      const settled = $.evolve({ store: null });

      return store.trim() === (receipt.payee ?? "")
        ? settled
        : settled.run(change({ payee: textOrNull(store) }));
    };

    return ReceiptHeaderMessage.match(message, {
      UpdatedStore: ({ listed, store }) =>
        listed && store !== receipt.payee ? saveStore(store) : $.evolve({ store }),
      LeftStore: () => ($.model.store === null ? $.model : saveStore($.model.store)),
      PickedDate: ({ date }) => (date === "" ? $.model : $.run(change({ date }))),
      UpdatedTime: ({ time }) => $.evolve({ time }),
      LeftTime: () => {
        const { time } = $.model;
        const settled = $.evolve({ time: null });

        return time === null || textOrNull(time) === receipt.time
          ? settled
          : settled.run(change({ time: textOrNull(time) }));
      },
      CommittedTotal: ({ total }) => $.run(change({ total })),
      CommittedNotes: ({ text }) => $.run(change({ notes: textOrNull(text) })),
      FailedWrite: (problem) => $.run(notifyFailure(problem)),
    });
  },
  view: (h, model) => {
    const { receipt } = h.props;

    return h.div
      .class("grid grid-cols-2 gap-2 border-t pt-3 @2xl:grid-cols-[minmax(0,2fr)_9rem_6rem_8rem]")
      .children(
        Labelled(
          h,
          "Store",
          h.div
            .on("focusout", ({ within }) => (within ? undefined : ReceiptHeaderMessage.LeftStore()))
            .children(
              StorePicker(h, {
                props: { value: model.store ?? receipt.payee ?? "" },
                onEmit: {
                  Updated: ({ listed, text }) =>
                    ReceiptHeaderMessage.UpdatedStore({ store: text, listed }),
                },
              }),
            ),
          "col-span-2 @2xl:col-span-1",
        ),
        Labelled(
          h,
          "Date",
          TextInput(h, {
            type: "date",
            label: "Date",
            value: receipt.date,
            onUpdate: (date) => ReceiptHeaderMessage.PickedDate({ date }),
          }),
        ),
        Labelled(
          h,
          "Time",
          TextInput(h, {
            type: "time",
            label: "Time",
            value: model.time ?? receipt.time ?? "",
            onUpdate: (time) => ReceiptHeaderMessage.UpdatedTime({ time }),
            onLeave: ReceiptHeaderMessage.LeftTime(),
          }),
        ),
        Labelled(
          h,
          "Total paid",
          AmountInput(h, {
            props: { label: "Total paid", class: "h-8 border-input", value: receipt.total },
            onEmit: {
              Committed: ({ amount }) => ReceiptHeaderMessage.CommittedTotal({ total: amount }),
            },
          }),
        ),
        h.div.class("col-span-2 @2xl:col-span-4").children(
          Labelled(
            h,
            "Notes",
            CellInput(h, {
              props: {
                label: "Notes",
                placeholder: "Notes",
                class: "border-input",
                value: receipt.notes ?? "",
              },
              onEmit: {
                Drafted: constUndefined,
                Committed: ({ text }) => ReceiptHeaderMessage.CommittedNotes({ text }),
              },
            }),
          ),
        ),
      );
  },
});
