import { Receipt } from "@reeve/contract/catalog";
import { Schema } from "effect";
import { constUndefined } from "effect/Function";
import { Command, UiSchema } from "effect/ui";
import type { View } from "effect/ui";
import { Html } from "effect/ui/html";
import { cn } from "@reeve/ui/cn";
import { TextInput } from "@reeve/ui/input";
import { writeAt } from "#api/book-data";
import { UpdateReceipt } from "#api/operations";
import { AmountInput } from "#books/components/AmountInput";
import { OpenBook } from "#books/components/OpenBook";
import { CellInput } from "#components/CellInput";
import { textOrNull } from "../measures.ts";
import { StorePicker } from "./StorePicker.ts";

const ReceiptHeaderMessage = UiSchema.TaggedEnum({
  UpdatedStore: { store: Schema.String, payeeId: Schema.NullOr(Schema.String) },
  LeftStore: {},
  PickedDate: { date: Schema.String },
  UpdatedTime: { time: Schema.String },
  LeftTime: {},
  CommittedTotal: { total: Schema.Finite },
  CommittedNotes: { text: Schema.String },
});

const Labelled = <M, R>(
  h: Html.H<M>,
  label: string,
  control: View.Content<M, R>,
  className?: string,
) =>
  h.div
    .class(cn("grid min-w-0 content-start gap-1", className))
    .children(h.span.class("text-xs text-muted-foreground").children(label), control);

const isRenamed = ({ payee, printedStore }: Receipt) =>
  payee !== null && printedStore !== null && printedStore !== payee;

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
      readonly payeeId?: string;
      readonly date?: string;
      readonly time?: string | null;
      readonly total?: number;
      readonly notes?: string | null;
    }) => UpdateReceipt.make(writeAt($.reads.book, receipt.id, payload)).pipe(Command.asNoop);

    const saveStore = (store: string) => {
      const settled = $.evolve({ store: null });
      return store.trim() === (receipt.payee ?? "")
        ? settled
        : settled.run(change({ payee: textOrNull(store) }));
    };

    return ReceiptHeaderMessage.match(message, {
      UpdatedStore: ({ payeeId, store }) =>
        payeeId === null || payeeId === receipt.payeeId
          ? $.evolve({ store })
          : $.evolve({ store: null }).run(change({ payeeId })),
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
            .class("grid gap-1")
            .on("focusout", ({ within }) => (within ? undefined : ReceiptHeaderMessage.LeftStore()))
            .children(
              StorePicker(h, {
                props: { value: model.store ?? receipt.payee ?? "" },
                onEmit: {
                  Updated: ({ payeeId, text }) =>
                    ReceiptHeaderMessage.UpdatedStore({ store: text, payeeId }),
                },
              }),
              isRenamed(receipt)
                ? h.span
                    .class("truncate text-xs text-muted-foreground")
                    .children(`Printed as ${receipt.printedStore ?? ""}`)
                : null,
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
            props: { label: "Total paid", class: "border-input sm:h-8", value: receipt.total },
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
                class: "border-input sm:h-8",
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
