import { Payee, PayeeActivity } from "@reeve/contract";
import { Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { Dialog } from "@reeve/ui-next/dialog";
import { Label } from "@reeve/ui-next/field";
import { Picker } from "@reeve/ui-next/picker";
import { RadioGroup } from "@reeve/ui-next/radio-group";
import { writeTo } from "#api/book-data";
import { describeFailure, FailureSchema } from "#api/failure";
import { OpenBook } from "#books/components/OpenBook";
import { plural } from "#components/plural";
import { Pane, PaneMessage } from "#pane/components/Pane";
import { notifyFailure } from "#toasts/services/Notify";
import { MergePayees } from "../services/MergePayees.ts";
import { FollowImports } from "./FollowImports.ts";

const MergeDialogMessage = UiSchema.TaggedEnum({
  PickedKept: { payee: Schema.String },
  UpdatedInto: { text: Schema.String },
  ToggledFollow: { follow: Schema.Boolean },
  ClickedMerge: { target: Schema.String },
  Closed: {},
  FailedMerge: FailureSchema.fields,
});

const countIn = (everyone: readonly Payee[]) => {
  const counts = new Map(everyone.map(({ id, transactionCount }) => [id, transactionCount]));

  return (payee: PayeeActivity) => counts.get(payee.id) ?? payee.transactionCount;
};

const ranked = (payees: readonly PayeeActivity[], everyone: readonly Payee[]) => {
  const count = countIn(everyone);

  return payees.toSorted((a, b) => count(b) - count(a));
};

export const MergeDialog = Html.component({
  name: "MergeDialog",
  props: Schema.Struct({
    payees: Schema.Array(PayeeActivity),
    everyone: Schema.Array(Payee),
  }),
  model: Schema.Struct({
    kept: Schema.NullOr(Schema.String),
    into: Schema.String,
    follow: Schema.Boolean,
  }),
  message: MergeDialogMessage,
  reads: { book: OpenBook },
}).make({
  init: () => ({ kept: null, into: "", follow: true }),
  update: {
    PickedKept: ($, { payee }) => $.evolve({ kept: payee }),
    UpdatedInto: ($, { text }) => $.evolve({ into: text }),
    ToggledFollow: ($, { follow }) => $.evolve({ follow }),
    ClickedMerge: ($, { target }) =>
      $.run(
        MergePayees.make(
          writeTo($.reads.book, {
            target,
            merge: $.props.payees.flatMap(({ id }) => (id === target ? [] : [id])),
            renameImports: $.model.follow,
          }),
        ).pipe(
          Command.match({
            onSuccess: () => MergeDialogMessage.Closed(),
            onFailure: (problem) => MergeDialogMessage.FailedMerge(describeFailure(problem)),
          }),
        ),
      ),
    Closed: ($) => $.send(Pane, PaneMessage.RequestedClose()),
    FailedMerge: ($, problem) => $.run(notifyFailure(problem)),
  },
  view: (h, model) => {
    const { everyone, payees } = h.props;
    const count = countIn(everyone);
    const rows = ranked(payees, everyone);
    const single = payees.length === 1 ? payees[0] : undefined;
    const others = everyone.filter(({ id }) => id !== single?.id);
    const wanted = model.into.trim().toLowerCase();

    const target =
      single === undefined
        ? (model.kept ?? rows[0]?.id)
        : others.find(({ name }) => name.toLowerCase() === wanted)?.id;

    const moved = payees.reduce((sum, payee) => sum + (payee.id === target ? 0 : count(payee)), 0);

    return Dialog(h, {
      key: "merge",
      open: true,
      class: "max-w-md",
      title: single === undefined ? `Merge ${payees.length} payees` : `Merge ${single.name}`,
      description: `${plural(moved, "transaction")} on every account, and any rules naming the others, move to the payee you keep. The others are deleted.`,
      onClose: MergeDialogMessage.Closed(),
      children: [
        single === undefined
          ? RadioGroup(h, {
              key: "kept",
              label: "Payee to keep",
              value: target ?? "",
              items: rows.map(({ id, name }) => ({ value: id, label: name })),
              onPick: (payee) => MergeDialogMessage.PickedKept({ payee }),
              children: (radio) =>
                rows.map((payee) =>
                  Label(h, "flex font-normal")
                    .key(payee.id)
                    .children(
                      radio(payee.id),
                      h.span.class("min-w-0 flex-1 truncate").children(payee.name),
                      h.span
                        .class("text-xs text-muted-foreground tabular-nums")
                        .children(plural(count(payee), "transaction")),
                    ),
                ),
            })
          : Picker(h, {
              props: {
                autofocus: true,
                label: "Merge into",
                placeholder: "Merge into…",
                value: model.into,
                items: others.map(({ id, name }) => ({ value: id, label: name })),
              },
              onEmit: { Updated: ({ value }) => MergeDialogMessage.UpdatedInto({ text: value }) },
            }),
        h.div.class("mt-4").children(
          FollowImports(h, {
            id: h.id("follow"),
            name: everyone.find(({ id }) => id === target)?.name ?? "",
            checked: model.follow,
            onToggle: (follow) => MergeDialogMessage.ToggledFollow({ follow }),
          }),
        ),
      ],
      footer: [
        Button(h, { variant: "ghost" }).on("click", MergeDialogMessage.Closed()).children("Cancel"),
        Button(h, {
          variant: "destructive",
          disabled: target === undefined,
          loading: h.isRunning(MergePayees),
        })
          .on("click", () =>
            target === undefined ? undefined : MergeDialogMessage.ClickedMerge({ target }),
          )
          .children("Merge"),
      ],
    });
  },
});
