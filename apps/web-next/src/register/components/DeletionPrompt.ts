import { Book } from "@reeve/contract";
import { Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { AlertDialog } from "@reeve/ui-next/dialog";
import { writeTo } from "#api/book-data";
import { describeFailure, FailureSchema } from "#api/failure";
import { notifyFailure } from "#toasts/services/Notify";
import { DeletionSchema, deletionTitle, deletionWords, needsConfirming } from "../deletion.ts";
import { DeleteTransactions } from "../services/DeleteTransactions.ts";
import { InspectDeletion } from "../services/InspectDeletion.ts";
import { MergeTransactions } from "../services/MergeTransactions.ts";

export const DeletionPromptMessage = UiSchema.TaggedEnum({
  InspectedDeletion: { deletion: DeletionSchema },
  ClickedDelete: {},
  ClickedMerge: { keep: Schema.String, drop: Schema.String },
  Closed: {},
  SucceededRemoval: {},
  Failed: FailureSchema.fields,
});

export const DeletionPromptEvents = UiSchema.TaggedEnum({ Removed: {} });

const failed = (problem: { readonly message: string }) =>
  DeletionPromptMessage.Failed(describeFailure(problem));

const removed = {
  onSuccess: () => DeletionPromptMessage.SucceededRemoval(),
  onFailure: failed,
};

const removing = (book: Book, ids: readonly string[], reconciled: number) =>
  DeleteTransactions.make(
    writeTo(book, reconciled > 0 ? { ids, confirmReconciled: true } : { ids }),
  ).pipe(Command.match(removed));

export const DeletionPrompt = Html.component({
  name: "DeletionPrompt",
  props: Schema.Struct({ book: Book, ids: Schema.Array(Schema.String) }),
  model: Schema.Struct({ deletion: Schema.NullOr(DeletionSchema), open: Schema.Boolean }),
  message: DeletionPromptMessage,
  events: DeletionPromptEvents,
  restore: false,
}).make({
  init: ($) =>
    $.set({ deletion: null, open: false }).run(
      InspectDeletion.make({ book: $.props.book.id, ids: $.props.ids }).pipe(
        Command.match({
          onSuccess: (deletion) => DeletionPromptMessage.InspectedDeletion({ deletion }),
          onFailure: failed,
        }),
      ),
    ),
  update: {
    InspectedDeletion: ($, { deletion }) =>
      needsConfirming(deletion)
        ? $.evolve({ deletion, open: true })
        : $.run(removing($.props.book, $.props.ids, 0)),
    ClickedDelete: ($) =>
      $.run(removing($.props.book, $.props.ids, $.model.deletion?.reconciled ?? 0)),
    ClickedMerge: ($, { drop, keep }) =>
      $.run(
        MergeTransactions.make(writeTo($.props.book, { keep, drop })).pipe(Command.match(removed)),
      ),
    Closed: ($) => $.evolve({ open: false }),
    SucceededRemoval: ($) => $.evolve({ open: false }).emit(DeletionPromptEvents.Removed()),
    Failed: ($, problem) => $.run(notifyFailure(problem)),
  },
  view: (h, { deletion, open }) => {
    if (deletion === null) {
      return h.div.class("contents");
    }

    const { copy } = deletion;

    return h.div.class("contents").children(
      AlertDialog(h, {
        key: "delete",
        open,
        title: deletionTitle(deletion),
        description: deletionWords(h.props.book, deletion),
        onClose: DeletionPromptMessage.Closed(),
        footer: [
          Button(h, { variant: "ghost" })
            .on("click", DeletionPromptMessage.Closed())
            .children("Cancel"),
          copy === null
            ? null
            : Button(h, { variant: "outline" })
                .on(
                  "click",
                  DeletionPromptMessage.ClickedMerge({ keep: copy.keep, drop: copy.drop }),
                )
                .children("Merge"),
          Button(h, { variant: "destructive" })
            .on("click", DeletionPromptMessage.ClickedDelete())
            .children("Delete anyway"),
        ],
      }),
    );
  },
});
