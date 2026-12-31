import { whenDone } from "#api/operation";
import { Account } from "@reeve/contract";
import { Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui/button";
import { Dialog } from "@reeve/ui/dialog";
import { TextInput } from "@reeve/ui/input";
import { OpenBook } from "#books/components/OpenBook";
import { UpdateAccount } from "#api/operations";

const RenameDialogMessage = UiSchema.TaggedEnum({
  UpdatedName: { name: Schema.String },
  Submitted: {},
  Closed: {},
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
            }).pipe(Command.map(whenDone(() => RenameDialogMessage.Closed()))),
          );
    },
    Closed: ($) => $.emit(RenameDialogEvents.Closed()),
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
