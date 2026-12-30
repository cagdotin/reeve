import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { Dialog } from "@reeve/ui-next/dialog";
import { TextInput } from "@reeve/ui-next/input";

const NameDialogMessage = UiSchema.TaggedEnum({
  Opened: { name: Schema.String },
  UpdatedName: { name: Schema.String },
  Submitted: {},
  Closed: {},
});

export const NameDialogEvents = UiSchema.TaggedEnum({
  Saved: { name: Schema.String },
  Closed: {},
});

export const NameDialog = Html.component({
  name: "NameDialog",
  props: Schema.Struct({ open: Schema.Boolean, title: Schema.String, name: Schema.String }),
  model: Schema.Struct({ name: Schema.String }),
  message: NameDialogMessage,
  events: NameDialogEvents,
}).make({
  init: ($) => ({ name: $.props.name }),
  onPropsChange: (props, previous) =>
    props.open && !previous.open ? NameDialogMessage.Opened({ name: props.name }) : undefined,
  update: {
    Opened: ($, { name }) => $.evolve({ name }),
    UpdatedName: ($, { name }) => $.evolve({ name }),
    Submitted: ($) => {
      const name = $.model.name.trim();

      return name === "" ? $.model : $.emit(NameDialogEvents.Saved({ name }));
    },
    Closed: ($) => $.emit(NameDialogEvents.Closed()),
  },
  view: (h, model) =>
    Dialog(h, {
      key: "name",
      open: h.props.open,
      title: h.props.title,
      class: "max-w-sm",
      onClose: NameDialogMessage.Closed(),
      onSubmit: NameDialogMessage.Submitted(),
      children: [
        TextInput(h, {
          label: "Name",
          autofocus: true,
          value: model.name,
          onUpdate: (name) => NameDialogMessage.UpdatedName({ name }),
        }),
      ],
      footer: [
        Button(h, { variant: "ghost" }).on("click", NameDialogMessage.Closed()).children("Cancel"),
        Button(h, { type: "submit" }).children("Save"),
      ],
    }),
});
