import { Payee } from "@reeve/contract";
import { Schema } from "effect";
import { Command, Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { Checkbox } from "@reeve/ui-next/checkbox";
import { Label } from "@reeve/ui-next/field";
import { Picker } from "@reeve/ui-next/picker";
import { RadioGroup } from "@reeve/ui-next/radio-group";
import { writeTo } from "#api/book-data";
import { describeFailure, FailureSchema } from "#api/failure";
import { OpenBook } from "#books/components/OpenBook";
import { plural } from "#components/plural";
import { notifyFailure } from "#toasts/services/Notify";
import { describeMerge, planMerge } from "../merge-plan.ts";
import { KeepPayeesApart } from "../services/KeepPayeesApart.ts";
import { MergePayees } from "../services/MergePayees.ts";

const SuggestedGroupMessage = UiSchema.TaggedEnum({
  PickedKept: { payee: Schema.String },
  ToggledIncluded: { payee: Schema.String, included: Schema.Boolean },
  UpdatedInto: { text: Schema.String },
  ClickedApart: {},
  ClickedMerge: {},
  FailedChange: FailureSchema.fields,
});

const SuggestedGroupModel = Schema.Struct({
  kept: Schema.NullOr(Schema.String),
  left: Schema.Array(Schema.String),
  typed: Schema.NullOr(Schema.String),
});

const SuggestedGroupProps = Schema.Struct({
  first: Payee,
  rest: Schema.Array(Payee),
  everyone: Schema.Array(Payee),
});

const choiceOf = (
  { everyone, first, rest }: typeof SuggestedGroupProps.Type,
  { kept: keptId, left, typed }: typeof SuggestedGroupModel.Type,
) => {
  const group = [first, ...rest];
  const kept = group.find(({ id }) => id === keptId) ?? first;
  const text = typed ?? kept.name;
  const included = group.filter(({ id }) => id === kept.id || !left.includes(id));

  return { group, kept, text, plan: planMerge({ everyone, included, kept, text }) };
};

const reported = {
  onSuccess: () => Component.noop,
  onFailure: (problem: { readonly message: string }) =>
    SuggestedGroupMessage.FailedChange(describeFailure(problem)),
};

export const SuggestedGroup = Html.component({
  name: "SuggestedGroup",
  props: SuggestedGroupProps,
  model: SuggestedGroupModel,
  message: SuggestedGroupMessage,
  reads: { book: OpenBook },
}).make({
  init: () => ({ kept: null, left: [], typed: null }),
  update: {
    PickedKept: ($, { payee }) => $.evolve({ kept: payee, typed: null }),
    ToggledIncluded: ($, { included, payee }) =>
      $.evolve({
        left: (left) => (included ? left.filter((id) => id !== payee) : [...left, payee]),
      }),
    UpdatedInto: ($, { text }) => $.evolve({ typed: text }),
    ClickedApart: ($) =>
      $.run(
        KeepPayeesApart.make(
          writeTo($.reads.book, {
            payees: [$.props.first, ...$.props.rest].map(({ id }) => id),
          }),
        ).pipe(Command.match(reported)),
      ),
    ClickedMerge: ($) => {
      const { merge, rename, target } = choiceOf($.props, $.model).plan;
      const input = { target: target.id, merge, renameImports: true };
      const isRenamed = rename !== null && rename !== target.name;

      return $.run(
        MergePayees.make(
          writeTo($.reads.book, isRenamed ? { ...input, name: rename } : input),
        ).pipe(Command.match(reported)),
      );
    },
    FailedChange: ($, problem) => $.run(notifyFailure(problem)),
  },
  view: (h, model) => {
    const { group, kept, plan, text } = choiceOf(h.props, model);

    return h.section
      .class("grid grid-cols-1 gap-2 rounded-lg border p-3")
      .attr("aria-label", `Payees like ${kept.name}`)
      .children(
        RadioGroup(h, {
          key: "kept",
          label: `Payee to keep of ${kept.name}'s group`,
          value: kept.id,
          items: group.map(({ id, name }) => ({ value: id, label: name })),
          onPick: (payee) => SuggestedGroupMessage.PickedKept({ payee }),
          children: (radio) =>
            group.map((payee) =>
              h.div
                .key(payee.id)
                .class("flex items-center gap-2")
                .children(
                  Checkbox(h, {
                    key: payee.id,
                    label: `Include ${payee.name}`,
                    checked: payee.id === kept.id || !model.left.includes(payee.id),
                    disabled: payee.id === kept.id,
                    onToggle: (included) =>
                      SuggestedGroupMessage.ToggledIncluded({ payee: payee.id, included }),
                  }),
                  Label(h, "flex min-w-0 flex-1 font-normal").children(
                    radio(payee.id, `Keep ${payee.name}`),
                    h.span.class("min-w-0 flex-1 truncate").children(payee.name),
                    h.span
                      .class("text-xs text-muted-foreground tabular-nums")
                      .children(plural(payee.transactionCount, "transaction")),
                  ),
                ),
            ),
        }),
        h.div.class("grid gap-1").children(
          Picker(h, {
            props: {
              label: "Merge into",
              placeholder: "A payee, or a new name",
              value: text,
              items: h.props.everyone.map(({ id, name }) => ({ value: id, label: name })),
            },
            onEmit: {
              Updated: ({ value }) => SuggestedGroupMessage.UpdatedInto({ text: value }),
            },
          }),
          h.p.class("text-xs text-muted-foreground").children(describeMerge(plan, kept)),
        ),
        h.div.class("flex flex-wrap justify-end gap-2").children(
          Button(h, { variant: "ghost", loading: h.isRunning(KeepPayeesApart) })
            .on("click", SuggestedGroupMessage.ClickedApart())
            .children("Keep apart"),
          Button(h, {
            variant: "outline",
            class: "max-w-full",
            disabled: plan.merge.length === 0 || text.trim() === "",
            loading: h.isRunning(MergePayees),
          })
            .on("click", SuggestedGroupMessage.ClickedMerge())
            .children(
              h.span.class("truncate").children(`Merge into ${plan.rename ?? plan.target.name}`),
            ),
        ),
      );
  },
});
