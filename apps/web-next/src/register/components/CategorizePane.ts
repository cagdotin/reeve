import { CategoryGroup } from "@reeve/contract";
import { Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { Icon } from "@reeve/ui-next/icon";
import { Check } from "@reeve/ui-next/icons";
import { writeTo } from "#api/book-data";
import { describeFailure } from "#api/failure";
import { OpenBook } from "#books/components/OpenBook";
import { CategorySelect } from "#categories/components/CategorySelect";
import { plural } from "#components/plural";
import { Pane, PaneMessage } from "#pane/components/Pane";
import { PaneFrame } from "#pane/components/PaneFrame";
import { PaneActions } from "#pane/form";
import { selectionInput, SelectionSchema } from "../selection.ts";
import { UpdateTransactions } from "../services/UpdateTransactions.ts";

export const CategorizePaneMessage = UiSchema.TaggedEnum({
  PickedCategory: { category: Schema.NullOr(Schema.String) },
  RequestedSave: {},
  ClickedCancel: {},
  SucceededSave: {},
  FailedSave: { message: Schema.String },
});

export const CategorizePaneEvents = UiSchema.TaggedEnum({ Saved: {} });

export const CategorizePane = Html.component({
  name: "CategorizePane",
  props: Schema.Struct({ selection: SelectionSchema, groups: Schema.Array(CategoryGroup) }),
  model: Schema.Struct({ category: Schema.NullOr(Schema.String) }),
  message: CategorizePaneMessage,
  events: CategorizePaneEvents,
  reads: {
    book: OpenBook,
    pane: {
      provider: Pane,
      report: ({ category }) => ({ dirty: category !== null }),
      onChange: ({ saveAsked }) => (saveAsked ? CategorizePaneMessage.RequestedSave() : undefined),
    },
  },
}).make({
  init: () => ({ category: null }),
  update: {
    PickedCategory: ($, { category }) => $.evolve({ category }),
    RequestedSave: ($) => {
      const { category } = $.model;

      return category === null
        ? $.send(Pane, PaneMessage.FailedSave({ message: "Choose a category" }))
        : $.send(Pane, PaneMessage.StartedSave()).run(
            UpdateTransactions.make(
              writeTo($.reads.book, { ...selectionInput($.props.selection), category }),
            ).pipe(
              Command.match({
                onSuccess: () => CategorizePaneMessage.SucceededSave(),
                onFailure: (problem) =>
                  CategorizePaneMessage.FailedSave({ message: describeFailure(problem).message }),
              }),
            ),
          );
    },
    ClickedCancel: ($) => $.send(Pane, PaneMessage.CancelledEditor()),
    SucceededSave: ($) =>
      $.send(Pane, PaneMessage.SucceededSave()).emit(CategorizePaneEvents.Saved()),
    FailedSave: ($, problem) => $.send(Pane, PaneMessage.FailedSave(problem)),
  },
  view: (h, { category }) =>
    PaneFrame(h, {
      props: { title: `Categorize ${plural(h.props.selection.length, "transaction")}` },
      slots: {
        body: CategorySelect(h, {
          groups: h.props.groups,
          income: true,
          value: category,
          onPick: (picked) => CategorizePaneMessage.PickedCategory({ category: picked }),
        }),
        footer: PaneActions(h, {
          children: [
            Button(h, { variant: "ghost" })
              .on("click", CategorizePaneMessage.ClickedCancel())
              .children("Cancel"),
            Button(h, { disabled: category === null, loading: h.reads.pane.saving })
              .on("click", CategorizePaneMessage.RequestedSave())
              .children(Icon(h, Check), "Save"),
          ],
        }),
      },
    }),
});
