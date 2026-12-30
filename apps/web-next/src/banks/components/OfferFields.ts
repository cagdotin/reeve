import { BankAccountOffer } from "@reeve/contract/catalog";
import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Checkbox } from "@reeve/ui-next/checkbox";
import { Label, LabeledField } from "@reeve/ui-next/field";
import { TextInput } from "@reeve/ui-next/input";
import { ChoiceSelect } from "@reeve/ui-next/select";
import { ChoiceSchema, LEAVE_OUT, NEW_ACCOUNT, offerName } from "../linking.ts";

const TargetSchema = Schema.Struct({ value: Schema.String, label: Schema.String });

const OfferFieldsMessage = UiSchema.TaggedEnum({ ChangedChoice: { choice: ChoiceSchema } });

export const OfferFieldsEvents = UiSchema.TaggedEnum({ Changed: { choice: ChoiceSchema } });

export const OfferFields = Html.component({
  name: "OfferFields",
  props: Schema.Struct({
    offer: BankAccountOffer,
    feeds: Schema.NullOr(Schema.String),
    choice: ChoiceSchema,
    targets: Schema.Array(TargetSchema),
  }),
  model: Schema.Null,
  message: OfferFieldsMessage,
  events: OfferFieldsEvents,
}).make({
  init: () => null,
  update: ($, { choice }) => $.emit(OfferFieldsEvents.Changed({ choice })),
  view: (h) => {
    const { choice, feeds, offer, targets } = h.props;
    const name = offerName(offer);

    const change = (next: Partial<typeof choice>) =>
      OfferFieldsMessage.ChangedChoice({ choice: { ...choice, ...next } });

    return h.fieldset.class("flex flex-col gap-2 border-b pb-4 last:border-b-0").children(
      h.legend
        .class("text-sm font-medium")
        .children(
          name,
          offer.currency === null
            ? null
            : h.span.class("font-normal text-muted-foreground").children(` ${offer.currency}`),
        ),
      offer.iban === null
        ? null
        : h.div.class("text-xs break-all text-muted-foreground").children(offer.iban),
      feeds === null
        ? ChoiceSelect(h, {
            key: "target",
            props: { label: `Feed from ${name}`, items: targets, value: choice.target },
            onEmit: { Picked: ({ value }) => change({ target: value }) },
          })
        : h.div.class("text-sm").children(`Feeds ${feeds}`),
      choice.target === NEW_ACCOUNT && feeds === null
        ? LabeledField(h, "Account name", (id) =>
            TextInput(h, {
              id,
              required: true,
              value: choice.name,
              onUpdate: (next) => change({ name: next }),
            }),
          )
        : null,
      choice.target === NEW_ACCOUNT && feeds === null
        ? Label(h, "flex").children(
            Checkbox(h, {
              key: "on-budget",
              checked: choice.onBudget,
              onToggle: (onBudget) => change({ onBudget }),
            }),
            "On budget",
          )
        : null,
      choice.target !== LEAVE_OUT && feeds === null
        ? LabeledField(h, "First day to take (optional)", (id) =>
            TextInput(h, {
              id,
              type: "date",
              value: choice.historyStart,
              onUpdate: (historyStart) => change({ historyStart }),
            }),
          )
        : null,
    );
  },
});
