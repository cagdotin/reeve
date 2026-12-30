import { Account } from "@reeve/contract";
import { Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { Checkbox } from "@reeve/ui-next/checkbox";
import { Dialog } from "@reeve/ui-next/dialog";
import { Label, LabeledField } from "@reeve/ui-next/field";
import { TextInput } from "@reeve/ui-next/input";
import { describeFailure, FailureSchema } from "#api/failure";
import { OpenBook } from "#books/components/OpenBook";
import { money } from "#books/format";
import { Money } from "#books/components/Money";
import { notifyFailure } from "#toasts/services/Notify";
import { reckon } from "../reconcile.ts";
import { ReconcileAccount } from "../services/ReconcileAccount.ts";

const ReconcileDialogMessage = UiSchema.TaggedEnum({
  UpdatedStatement: { text: Schema.String },
  ToggledAdjust: { adjust: Schema.Boolean },
  Submitted: {},
  Closed: {},
  FailedReconcile: FailureSchema.fields,
});

export const ReconcileDialogEvents = UiSchema.TaggedEnum({ Closed: {} });

export const ReconcileDialog = Html.component({
  name: "ReconcileDialog",
  props: Schema.Struct({ account: Account, open: Schema.Boolean }),
  model: Schema.Struct({ typed: Schema.NullOr(Schema.String), adjust: Schema.Boolean }),
  message: ReconcileDialogMessage,
  events: ReconcileDialogEvents,
  reads: { book: OpenBook },
}).make({
  init: () => ({ typed: null, adjust: false }),
  update: {
    UpdatedStatement: ($, { text }) => $.evolve({ typed: text }),
    ToggledAdjust: ($, { adjust }) => $.evolve({ adjust }),
    Submitted: ($) => {
      const { account } = $.props;
      const { adjust, typed } = $.model;
      const { balance, ready } = reckon($.reads.book, { typed, adjust, cleared: account.cleared });

      return balance === null || !ready
        ? $.model
        : $.run(
            ReconcileAccount.make({
              params: { book: $.reads.book.id, id: account.id },
              payload: { balance, adjust },
            }).pipe(
              Command.match({
                onSuccess: () => ReconcileDialogMessage.Closed(),
                onFailure: (problem) =>
                  ReconcileDialogMessage.FailedReconcile(describeFailure(problem)),
              }),
            ),
          );
    },
    Closed: ($) => $.emit(ReconcileDialogEvents.Closed()),
    FailedReconcile: ($, problem) => $.run(notifyFailure(problem)),
  },
  view: (h, model) => {
    const { account } = h.props;
    const { book } = h.reads;
    const { difference, ready } = reckon(book, { ...model, cleared: account.cleared });

    const figure = (label: string, amount: number) =>
      h.div
        .class("flex justify-between text-sm")
        .children(
          h.span.class("text-muted-foreground").children(label),
          Money(h, book, { amount }),
        );

    return Dialog(h, {
      key: "reconcile",
      open: h.props.open,
      class: "max-w-sm",
      panelClass: "grid gap-3",
      title: `Reconcile ${account.name}`,
      description:
        "Enter the balance on your bank statement. Clear the transactions it shows until the cleared balance matches; reconciling then locks them.",
      onClose: ReconcileDialogMessage.Closed(),
      onSubmit: ReconcileDialogMessage.Submitted(),
      children: [
        LabeledField(h, "Statement balance", (id) =>
          TextInput(h, {
            id,
            autofocus: true,
            inputMode: "decimal",
            value: model.typed ?? money(book, account.cleared),
            onUpdate: (text) => ReconcileDialogMessage.UpdatedStatement({ text }),
          }),
        ),
        figure("Cleared balance", account.cleared),
        difference === 0 ? null : figure("Difference", difference),
        difference === 0
          ? null
          : Label(h, "font-normal").children(
              Checkbox(h, {
                key: "adjust",
                checked: model.adjust,
                onToggle: (adjust) => ReconcileDialogMessage.ToggledAdjust({ adjust }),
              }),
              "Add an adjustment transaction for the difference",
            ),
      ],
      footer: [
        Button(h, { variant: "ghost" })
          .on("click", ReconcileDialogMessage.Closed())
          .children("Cancel"),
        Button(h, { type: "submit", disabled: !ready }).children("Reconcile"),
      ],
    });
  },
});
