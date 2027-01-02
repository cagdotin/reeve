import { Book } from "@reeve/contract";
import { Receipt } from "@reeve/contract/catalog";
import { Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui/button";
import { LabeledField, TextField } from "@reeve/ui/field";
import { TextArea } from "@reeve/ui/textarea";
import { writeAt } from "#api/book-data";
import { describeFailure } from "#api/failure";
import { TryUpdateReceipt } from "#api/operations";
import { Pane, PaneMessage } from "#pane/components/Pane";
import { PaneFrame } from "#pane/components/PaneFrame";
import { PaneActions } from "#pane/form";
import {
  isReceiptEdited,
  readTotal,
  receiptChanges,
  ReceiptDraftSchema,
  receiptDraftOf,
  receiptProblem,
} from "../receipt-draft.ts";
import { StorePicker } from "./StorePicker.ts";

export const ReceiptEditorMessage = UiSchema.TaggedEnum({
  UpdatedDraft: { draft: ReceiptDraftSchema },
  RequestedSave: {},
  ClickedCancel: {},
  SucceededSave: {},
  FailedSave: { message: Schema.String },
});

export const ReceiptEditor = Html.component({
  name: "ReceiptEditor",
  props: Schema.Struct({ book: Book, receipt: Receipt }),
  model: Schema.Struct({ opened: ReceiptDraftSchema, draft: ReceiptDraftSchema }),
  message: ReceiptEditorMessage,
  reads: {
    pane: {
      provider: Pane,
      report: ({ draft, opened }) => ({ dirty: isReceiptEdited(draft, opened) }),
      onChange: ({ saveAsked }) => (saveAsked ? ReceiptEditorMessage.RequestedSave() : undefined),
    },
  },
}).make({
  init: ({ props }) => {
    const opened = receiptDraftOf(props.book, props.receipt);
    return { opened, draft: opened };
  },
  update: {
    UpdatedDraft: ($, { draft }) => $.evolve({ draft }),
    RequestedSave: ($) => {
      const { book, receipt } = $.props;
      const { draft, opened } = $.model;
      const problem = receiptProblem(book, draft);
      return problem === null
        ? $.send(Pane, PaneMessage.StartedSave()).run(
            TryUpdateReceipt.make(
              writeAt(book, receipt.id, receiptChanges(book, draft, opened)),
            ).pipe(
              Command.match({
                onSuccess: () => ReceiptEditorMessage.SucceededSave(),
                onFailure: (failure) =>
                  ReceiptEditorMessage.FailedSave({ message: describeFailure(failure).message }),
              }),
            ),
          )
        : $.send(Pane, PaneMessage.FailedSave({ message: problem }));
    },
    ClickedCancel: ($) => $.send(Pane, PaneMessage.CancelledEditor()),
    SucceededSave: ($) => $.send(Pane, PaneMessage.SucceededSave()),
    FailedSave: ($, problem) => $.send(Pane, PaneMessage.FailedSave(problem)),
  },
  view: (h, { draft }) => {
    const { book } = h.props;
    const formId = h.id("form");
    const changed = (change: Partial<typeof draft>) =>
      ReceiptEditorMessage.UpdatedDraft({ draft: { ...draft, ...change } });
    return PaneFrame(h, {
      props: { title: "Edit receipt" },
      slots: {
        body: h.form
          .id(formId)
          .class("grid gap-4")
          .on("submit", ReceiptEditorMessage.RequestedSave())
          .children(
            LabeledField(h, "Store", () =>
              StorePicker(h, {
                props: { value: draft.store },
                onEmit: { Updated: ({ payeeId, text }) => changed({ store: text, payeeId }) },
              }),
            ),
            h.div.class("grid grid-cols-2 gap-3").children(
              TextField(h, "Date", {
                type: "date",
                value: draft.date,
                onUpdate: (date) => changed({ date }),
              }),
              TextField(h, "Time", {
                type: "time",
                value: draft.time,
                onUpdate: (time) => changed({ time }),
              }),
            ),
            TextField(h, "Total paid", {
              inputMode: "decimal",
              value: draft.total,
              invalid: readTotal(book, draft.total) === null,
              onUpdate: (total) => changed({ total }),
            }),
            LabeledField(h, "Notes", () =>
              TextArea(h, {
                label: "Notes",
                value: draft.notes,
                onUpdate: (notes) => changed({ notes }),
              }),
            ),
          ),
        footer: PaneActions(h, {
          children: [
            Button(h, { variant: "ghost" })
              .on("click", ReceiptEditorMessage.ClickedCancel())
              .children("Cancel"),
            Button(h, { type: "submit", loading: h.reads.pane.saving })
              .attr("form", formId)
              .children("Save"),
          ],
        }),
      },
    });
  },
});
