import { Schema } from "effect";
import { Command, Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { Icon } from "@reeve/ui-next/icon";
import { ArrowLeftRight, Merge, Tag, Trash2 } from "@reeve/ui-next/icons";
import { writeTo } from "#api/book-data";
import { describeFailure, FailureSchema } from "#api/failure";
import { OpenBook } from "#books/components/OpenBook";
import { TableToolbar } from "#components/table";
import { notifyFailure } from "#toasts/services/Notify";
import { MakeTransfer } from "../services/MakeTransfer.ts";
import { MergeTransactions } from "../services/MergeTransactions.ts";
import { UpdateTransactions } from "../services/UpdateTransactions.ts";

const PairSchema = Schema.Struct({ first: Schema.String, second: Schema.String });

const SelectionBarMessage = UiSchema.TaggedEnum({
  ClickedCategorize: {},
  ClickedMarkCleared: { account: Schema.String },
  ClickedMerge: PairSchema.fields,
  ClickedMakeTransfer: PairSchema.fields,
  ClickedDelete: {},
  ClickedClear: {},
  SucceededJoin: {},
  FailedChange: FailureSchema.fields,
});

export const SelectionBarEvents = UiSchema.TaggedEnum({
  RequestedCategorize: {},
  RequestedDelete: {},
  RequestedClear: {},
});

const onFailure = (problem: { readonly message: string }) =>
  SelectionBarMessage.FailedChange(describeFailure(problem));

const joined = { onSuccess: () => SelectionBarMessage.SucceededJoin(), onFailure };

export const SelectionBar = Html.component({
  name: "SelectionBar",
  props: Schema.Struct({
    ids: Schema.Array(Schema.String),
    account: Schema.NullOr(Schema.String),
  }),
  model: Schema.Null,
  message: SelectionBarMessage,
  events: SelectionBarEvents,
  reads: { book: OpenBook },
  slots: ["filters"],
}).make({
  init: () => null,
  update: {
    ClickedCategorize: ($) => $.emit(SelectionBarEvents.RequestedCategorize()),
    ClickedMarkCleared: ($, { account }) =>
      $.run(
        UpdateTransactions.make(
          writeTo($.reads.book, { ids: $.props.ids, account, cleared: true }),
        ).pipe(Command.match({ onSuccess: () => Component.noop, onFailure })),
      ),
    ClickedMerge: ($, { first, second }) =>
      $.run(
        MergeTransactions.make(writeTo($.reads.book, { keep: first, drop: second })).pipe(
          Command.match(joined),
        ),
      ),
    ClickedMakeTransfer: ($, { first, second }) =>
      $.run(
        MakeTransfer.make(writeTo($.reads.book, { from: first, to: second })).pipe(
          Command.match(joined),
        ),
      ),
    ClickedDelete: ($) => $.emit(SelectionBarEvents.RequestedDelete()),
    ClickedClear: ($) => $.emit(SelectionBarEvents.RequestedClear()),
    SucceededJoin: ($) => $.emit(SelectionBarEvents.RequestedClear()),
    FailedChange: ($, problem) => $.run(notifyFailure(problem)),
  },
  view: (h) => {
    const { account, ids } = h.props;
    const [first, second, ...others] = ids;

    const pair =
      first === undefined || second === undefined || others.length > 0 ? null : { first, second };

    if (first === undefined) {
      return TableToolbar(h).children(h.slots.filters);
    }

    return TableToolbar(h).children(
      h.span.class("px-2 text-[13px] font-medium").children(`${ids.length} selected`),
      Button(h, { variant: "ghost" })
        .on("click", SelectionBarMessage.ClickedCategorize())
        .children(Icon(h, Tag), "Categorize"),
      account === null
        ? null
        : Button(h, { variant: "ghost" })
            .on("click", SelectionBarMessage.ClickedMarkCleared({ account }))
            .children("Mark cleared"),
      pair === null
        ? null
        : Button(h, { variant: "ghost" })
            .attr("title", "Keep the first selected, merging the second into it")
            .on("click", SelectionBarMessage.ClickedMerge(pair))
            .children(Icon(h, Merge), "Merge"),
      pair === null || account !== null
        ? null
        : Button(h, { variant: "ghost" })
            .attr("title", "Join two sides of one movement between accounts into one transfer")
            .on("click", SelectionBarMessage.ClickedMakeTransfer(pair))
            .children(Icon(h, ArrowLeftRight), "Make transfer"),
      Button(h, { variant: "ghost", class: "text-destructive-foreground" })
        .on("click", SelectionBarMessage.ClickedDelete())
        .children(Icon(h, Trash2), "Delete"),
      Button(h, { variant: "ghost", class: "ms-auto" })
        .on("click", SelectionBarMessage.ClickedClear())
        .children("Clear selection"),
    );
  },
});
