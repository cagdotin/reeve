import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui/button";
import { AlertDialog } from "@reeve/ui/dialog";
import { Pane, PaneMessage } from "./Pane.ts";

const PanePromptMessage = UiSchema.TaggedEnum({
  KeptEditing: {},
  DiscardedChanges: {},
  AskedToSave: {},
});

export const PanePrompt = Html.component({
  name: "PanePrompt",
  model: Schema.Null,
  message: PanePromptMessage,
  reads: { pane: Pane },
}).make({
  init: () => null,
  update: ($, message) =>
    $.send(
      Pane,
      PanePromptMessage.match(message, {
        KeptEditing: () => PaneMessage.KeptEditing(),
        DiscardedChanges: () => PaneMessage.DiscardedChanges(),
        AskedToSave: () => PaneMessage.AskedToSave(),
      }),
    ),
  view: (h) => {
    const { asking, saving } = h.reads.pane;
    return AlertDialog(h, {
      key: "prompt",
      open: asking,
      title: "Save your changes?",
      description: "This editor has changes that are not saved yet.",
      onClose: PanePromptMessage.KeptEditing(),
      leave: null,
      footer: [
        Button(h, { variant: "ghost", disabled: saving })
          .on("click", PanePromptMessage.KeptEditing())
          .children("Keep editing"),
        Button(h, { variant: "outline", disabled: saving })
          .on("click", PanePromptMessage.DiscardedChanges())
          .children("Discard changes"),
        Button(h, { loading: saving })
          .on("click", PanePromptMessage.AskedToSave())
          .children("Save and continue"),
      ],
    });
  },
});
