import { Payee, PayeeActivity } from "@reeve/contract";
import { Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { Dialog } from "@reeve/ui-next/dialog";
import { writeTo } from "#api/book-data";
import { describeFailure, FailureSchema } from "#api/failure";
import { OpenBook } from "#books/components/OpenBook";
import { Pane, PaneMessage } from "#pane/components/Pane";
import { notifyFailure } from "#toasts/services/Notify";
import { deletionOf } from "../deletion.ts";
import { DeletePayees } from "../services/DeletePayees.ts";

const DeleteDialogMessage = UiSchema.TaggedEnum({
  ClickedDelete: {},
  Closed: {},
  FailedDelete: FailureSchema.fields,
});

export const DeleteDialog = Html.component({
  name: "DeleteDialog",
  props: Schema.Struct({
    payees: Schema.Array(PayeeActivity),
    everyone: Schema.Array(Payee),
  }),
  model: Schema.Null,
  message: DeleteDialogMessage,
  reads: { book: OpenBook },
}).make({
  init: () => null,
  update: {
    ClickedDelete: ($) =>
      $.run(
        DeletePayees.make(writeTo($.reads.book, { ids: $.props.payees.map(({ id }) => id) })).pipe(
          Command.match({
            onSuccess: () => DeleteDialogMessage.Closed(),
            onFailure: (problem) => DeleteDialogMessage.FailedDelete(describeFailure(problem)),
          }),
        ),
      ),
    Closed: ($) => $.send(Pane, PaneMessage.RequestedClose()),
    FailedDelete: ($, problem) => $.run(notifyFailure(problem)),
  },
  view: (h) => {
    const { blocked, consequence, title } = deletionOf(h.props.payees, h.props.everyone);

    return Dialog(h, {
      key: "delete",
      open: true,
      class: "max-w-md",
      title,
      description: consequence,
      onClose: DeleteDialogMessage.Closed(),
      footer: [
        Button(h, { variant: "ghost" })
          .on("click", DeleteDialogMessage.Closed())
          .children("Cancel"),
        Button(h, {
          variant: "destructive",
          disabled: blocked,
          loading: h.isRunning(DeletePayees),
        })
          .on("click", DeleteDialogMessage.ClickedDelete())
          .children("Delete"),
      ],
    });
  },
});
