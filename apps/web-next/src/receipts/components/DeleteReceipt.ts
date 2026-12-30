import { Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { Dialog } from "@reeve/ui-next/dialog";
import { describeFailure, FailureSchema } from "#api/failure";
import { OpenBook } from "#books/components/OpenBook";
import { day } from "#books/format";
import { notifyFailure } from "#toasts/services/Notify";
import { deleteConsequences, DeleteTargetSchema } from "../deletion.ts";
import { DeleteReceipt } from "../services/DeleteReceipt.ts";

const DeleteReceiptMessage = UiSchema.TaggedEnum({
  ClickedDelete: {},
  Closed: {},
  SucceededDelete: {},
  FailedDelete: FailureSchema.fields,
});

export const DeleteReceiptEvents = UiSchema.TaggedEnum({ Closed: {}, Deleted: {} });

export const DeleteReceiptDialog = Html.component({
  name: "DeleteReceiptDialog",
  props: Schema.Struct({ target: DeleteTargetSchema }),
  model: Schema.Null,
  message: DeleteReceiptMessage,
  events: DeleteReceiptEvents,
  reads: { book: OpenBook },
}).make({
  init: () => null,
  update: {
    ClickedDelete: ($) =>
      $.run(
        DeleteReceipt.make({ params: { book: $.reads.book.id, id: $.props.target.id } }).pipe(
          Command.match({
            onSuccess: () => DeleteReceiptMessage.SucceededDelete(),
            onFailure: (problem) => DeleteReceiptMessage.FailedDelete(describeFailure(problem)),
          }),
        ),
      ),
    Closed: ($) => $.emit(DeleteReceiptEvents.Closed()),
    SucceededDelete: ($) => $.emit(DeleteReceiptEvents.Deleted()),
    FailedDelete: ($, problem) => $.run(notifyFailure(problem)),
  },
  view: (h) => {
    const { target } = h.props;

    return Dialog(h, {
      key: "delete-receipt",
      open: true,
      class: "max-w-md",
      title: `Delete the receipt from ${target.payee ?? "no store"}, ${day(h.reads.book, target.date)}?`,
      description: h.span
        .class("grid gap-2")
        .children(deleteConsequences(target).map((line) => h.span.key(line).children(line))),
      onClose: DeleteReceiptMessage.Closed(),
      footer: [
        Button(h, { variant: "ghost" })
          .on("click", DeleteReceiptMessage.Closed())
          .children("Cancel"),
        Button(h, { variant: "destructive", loading: h.isRunning(DeleteReceipt) })
          .on("click", DeleteReceiptMessage.ClickedDelete())
          .children("Delete receipt"),
      ],
    });
  },
});
