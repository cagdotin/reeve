import { Account } from "@reeve/contract";
import { Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { Dialog } from "@reeve/ui-next/dialog";
import { TextInput } from "@reeve/ui-next/input";
import { describeFailure, FailureSchema } from "#api/failure";
import { OpenBook } from "#books/components/OpenBook";
import { notifyFailure } from "#toasts/services/Notify";
import { UpdateAccount } from "../services/UpdateAccount.ts";

const RenameDialogMessage = UiSchema.TaggedEnum({
  UpdatedName: { name: Schema.String },
  Submitted: {},
  Closed: {},
  FailedRename: FailureSchema.fields,
});

export const RenameDialogEvents = UiSchema.TaggedEnum({ Closed: {} });

export const RenameDialog = Html.component({
  name: "RenameDialog",
  props: Schema.Struct({ account: Account, open: Schema.Boolean }),
  model: Schema.Struct({ name: Schema.String }),
  message: RenameDialogMessage,
  events: RenameDialogEvents,
  reads: { book: OpenBook },
}).make({
  init: ($) => ({ name: $.props.account.name }),
  update: {
    UpdatedName: ($, { name }) => $.evolve({ name }),
    Submitted: ($) => {
      const name = $.model.name.trim();

      return name === ""
        ? $.model
        : $.run(
            UpdateAccount.make({
              params: { book: $.reads.book.id, id: $.props.account.id },
              payload: { name },
            }).pipe(
              Command.match({
                onSuccess: () => RenameDialogMessage.Closed(),
                onFailure: (problem) => RenameDialogMessage.FailedRename(describeFailure(problem)),
              }),
            ),
          );
    },
    Closed: ($) => $.emit(RenameDialogEvents.Closed()),
    FailedRename: ($, problem) => $.run(notifyFailure(problem)),
  },
  view: (h, { name }) =>
    Dialog(h, {
      key: "rename",
      open: h.props.open,
      class: "max-w-sm",
      title: "Rename account",
      onClose: RenameDialogMessage.Closed(),
      onSubmit: RenameDialogMessage.Submitted(),
      children: [
        TextInput(h, {
          label: "Name",
          autofocus: true,
          value: name,
          onUpdate: (next) => RenameDialogMessage.UpdatedName({ name: next }),
        }),
      ],
      footer: [
        Button(h, { variant: "ghost" })
          .on("click", RenameDialogMessage.Closed())
          .children("Cancel"),
        Button(h, { type: "submit", disabled: name.trim() === "" }).children("Rename"),
      ],
    }),
});
