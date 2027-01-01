import { Account } from "@reeve/contract";
import { Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui/button";
import { Dialog } from "@reeve/ui/dialog";
import { whenDone } from "#api/operation";
import { DeleteAccount } from "#api/operations";
import { OpenBook } from "#books/components/OpenBook";
import { replaceWith } from "#navigation";
import { AppRoute } from "#routes";

const DeleteAccountDialogMessage = UiSchema.TaggedEnum({
  ClickedDelete: {},
  Deleted: {},
  Closed: {},
});

export const DeleteAccountDialogEvents = UiSchema.TaggedEnum({ Closed: {} });

export const DeleteAccountDialog = Html.component({
  name: "DeleteAccountDialog",
  props: Schema.Struct({ account: Account, open: Schema.Boolean }),
  model: Schema.Null,
  message: DeleteAccountDialogMessage,
  events: DeleteAccountDialogEvents,
  reads: { book: OpenBook },
}).make({
  init: () => null,
  update: {
    ClickedDelete: ($) =>
      $.run(
        DeleteAccount.make({
          params: { book: $.reads.book.id, id: $.props.account.id },
        }).pipe(Command.map(whenDone(() => DeleteAccountDialogMessage.Deleted()))),
      ),
    Deleted: ($) => $.run(replaceWith(AppRoute.Register({ params: { account: "all" } }))),
    Closed: ($) => $.emit(DeleteAccountDialogEvents.Closed()),
  },
  view: (h) =>
    Dialog(h, {
      key: "delete",
      open: h.props.open,
      class: "max-w-sm",
      title: `Delete ${h.props.account.name}?`,
      description:
        "It has no transactions. Its note and bank link go with it, and undo brings them back. If the bank consent changed since, you may need to link the bank again.",
      onClose: DeleteAccountDialogMessage.Closed(),
      footer: [
        Button(h, { variant: "ghost" })
          .on("click", DeleteAccountDialogMessage.Closed())
          .children("Cancel"),
        Button(h, { variant: "destructive", loading: h.isRunning(DeleteAccount) })
          .on("click", DeleteAccountDialogMessage.ClickedDelete())
          .children("Delete account"),
      ],
    }),
});
