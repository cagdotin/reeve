import { AdjustmentKind, Receipt } from "@reeve/contract/catalog";
import type { ReceiptAdjustment } from "@reeve/contract/catalog";
import { Schema } from "effect";
import { constUndefined } from "effect/Function";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui/button";
import { Icon } from "@reeve/ui/icon";
import { Plus, Trash2 } from "@reeve/ui/icons";
import { FailureSchema } from "#api/failure";
import { reported } from "#api/reported";
import { AmountInput } from "#books/components/AmountInput";
import { OpenBook } from "#books/components/OpenBook";
import { CellInput } from "#components/CellInput";
import { notifyFailure } from "#toasts/services/Notify";
import { textOrNull } from "../measures.ts";
import { AddAdjustment } from "../services/AddAdjustment.ts";
import { DeleteAdjustment } from "../services/DeleteAdjustment.ts";
import { UpdateAdjustment } from "../services/UpdateAdjustment.ts";
import { KindSelect } from "./line-selects.ts";

const KINDS: readonly { readonly value: AdjustmentKind; readonly label: string }[] = [
  { value: "tax", label: "Tax" },
  { value: "discount", label: "Discount" },
  { value: "coupon", label: "Coupon" },
  { value: "tip", label: "Tip" },
  { value: "deposit", label: "Deposit" },
  { value: "fee", label: "Fee" },
  { value: "rounding", label: "Rounding" },
  { value: "other", label: "Other" },
];

const AdjustmentsMessage = UiSchema.TaggedEnum({
  ClickedAdd: {},
  PickedKind: { id: Schema.String, kind: AdjustmentKind },
  CommittedDescription: { id: Schema.String, text: Schema.String },
  CommittedAmount: { id: Schema.String, amount: Schema.Finite },
  ClickedDelete: { id: Schema.String },
  FailedWrite: FailureSchema.fields,
});

const AdjustmentsDefinition = Html.component({
  name: "Adjustments",
  props: Schema.Struct({ receipt: Receipt }),
  model: Schema.Null,
  message: AdjustmentsMessage,
  reads: { book: OpenBook },
});

const Row = AdjustmentsDefinition.fragment(
  (h, { amount, description, id, kind }: ReceiptAdjustment) =>
    h.div
      .key(id)
      .class("group/adj flex items-center gap-1 border-b py-0.5 last-of-type:border-b-0")
      .children(
        KindSelect(h, {
          key: `kind-${id}`,
          items: KINDS,
          value: kind,
          onPick: (picked) => AdjustmentsMessage.PickedKind({ id, kind: picked }),
        }),
        h.div.class("min-w-0 flex-1").children(
          CellInput(h, {
            key: `description-${id}`,
            props: { label: "Description", placeholder: "As printed", value: description ?? "" },
            onEmit: {
              Drafted: constUndefined,
              Committed: ({ text }) => AdjustmentsMessage.CommittedDescription({ id, text }),
            },
          }),
        ),
        h.div.class("w-22 shrink-0").children(
          AmountInput(h, {
            key: `amount-${id}`,
            props: { label: "Amount", value: amount },
            onEmit: {
              Committed: (event) =>
                AdjustmentsMessage.CommittedAmount({ id, amount: event.amount }),
            },
          }),
        ),
        Button(h, {
          size: "icon-xs",
          variant: "ghost",
          class: "text-muted-foreground opacity-40 group-hover/adj:opacity-100",
        })
          .attr("aria-label", "Delete adjustment")
          .on("click", AdjustmentsMessage.ClickedDelete({ id }))
          .children(Icon(h, Trash2)),
      ),
);

const failed = Command.match(reported(AdjustmentsMessage.FailedWrite));

export const Adjustments = AdjustmentsDefinition.make({
  init: () => null,
  update: ($, message) => {
    const book = $.reads.book.id;

    const change = (
      id: string,
      payload: {
        readonly kind?: AdjustmentKind;
        readonly amount?: number;
        readonly description?: string | null;
      },
    ) => $.run(UpdateAdjustment.make({ params: { book, id }, payload }).pipe(failed));

    return AdjustmentsMessage.match(message, {
      ClickedAdd: () =>
        $.run(
          AddAdjustment.make({
            params: { book, receipt: $.props.receipt.id },
            payload: { kind: "tax", amount: 0 },
          }).pipe(failed),
        ),
      PickedKind: ({ id, kind }) => change(id, { kind }),
      CommittedDescription: ({ id, text }) => change(id, { description: textOrNull(text) }),
      CommittedAmount: ({ amount, id }) => change(id, { amount }),
      ClickedDelete: ({ id }) =>
        $.run(DeleteAdjustment.make({ params: { book, id } }).pipe(failed)),
      FailedWrite: (problem) => $.run(notifyFailure(problem)),
    });
  },
  view: (h) => {
    const { adjustments } = h.props.receipt;

    return h.div.class("min-w-0").children(
      h.div
        .class("flex h-7 items-center gap-2 text-xs text-muted-foreground")
        .children(
          h.span.class("flex-1").children("Adjustments"),
          Button(h, { variant: "ghost" })
            .on("click", AdjustmentsMessage.ClickedAdd())
            .children(Icon(h, Plus), "Add"),
        ),
      adjustments.map((adjustment) => Row(h, adjustment)),
      adjustments.length === 0
        ? h.p
            .class("py-1 text-xs text-muted-foreground")
            .children(
              "Tax, discounts, coupons, tips, deposits and fees: signed, so a discount is negative.",
            )
        : null,
    );
  },
});
