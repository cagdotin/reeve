import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Pressable } from "@reeve/ui/button";
import { Icon } from "@reeve/ui/icon";
import { X } from "@reeve/ui/icons";
import { ChoiceSelect } from "@reeve/ui/select";
import { surfaceClass } from "@reeve/ui/surface";
import { OpenBook } from "#books/components/OpenBook";
import { money } from "#books/format";
import { namesOf } from "#rules/names";
import { recordQueries, recordsOf } from "#rules/record-queries";
import { conditionText, HeldConditions, keyedConditions } from "../conditions.ts";
import type { HeldCondition } from "../conditions.ts";
import { ConditionPopover } from "./ConditionPopover.ts";

const ConditionsOp = Schema.Literals(["and", "or"]);

const MATCHES = [
  { value: "and", label: "All of" },
  { value: "or", label: "Any of" },
] as const;

const FiltersMessage = UiSchema.TaggedEnum({
  Changed: { conditions: HeldConditions },
  PickedMatch: { conditionsOp: ConditionsOp },
});

export const FiltersEvents = UiSchema.TaggedEnum({
  Changed: { conditions: HeldConditions, conditionsOp: ConditionsOp },
});

export const AppliedFilters = Html.component({
  name: "AppliedFilters",
  props: Schema.Struct({
    conditions: Schema.optional(HeldConditions),
    conditionsOp: Schema.optional(ConditionsOp),
    adds: Schema.optional(Schema.Boolean),
  }),
  model: Schema.Null,
  message: FiltersMessage,
  events: FiltersEvents,
  reads: { book: OpenBook },
  queries: recordQueries,
}).make({
  init: () => null,
  update: {
    Changed: ($, { conditions }) =>
      $.emit(FiltersEvents.Changed({ conditions, conditionsOp: $.props.conditionsOp ?? "and" })),
    PickedMatch: ($, { conditionsOp }) =>
      $.emit(FiltersEvents.Changed({ conditions: $.props.conditions ?? [], conditionsOp })),
  },
  view: (h) => {
    const { adds = false, conditions = [], conditionsOp = "and" } = h.props;
    const names = namesOf(recordsOf(h.queries));
    const without = (index: number) => conditions.filter((_, at) => at !== index);
    const chip = (condition: HeldCondition, key: string, index: number) =>
      h.span
        .key(key)
        .class(surfaceClass("control", "inline-flex h-8 items-center overflow-hidden text-sm"))
        .children(
          ConditionPopover(h, {
            key,
            props: {
              look: "chip",
              condition,
              text: conditionText(condition, names, (amount) => money(h.reads.book, amount)),
            },
            onEmit: {
              Applied: ({ condition: next }) =>
                FiltersMessage.Changed({
                  conditions: conditions.map((each, at) => (at === index ? next : each)),
                }),
            },
          }),
          Pressable(
            h,
            "bare",
            "flex h-full items-center border-l border-input px-1.5 text-muted-foreground hover:bg-accent hover:text-foreground",
          )
            .attrs({ "aria-label": "Remove filter" })
            .on("click", FiltersMessage.Changed({ conditions: without(index) }))
            .children(Icon(h, X, "size-3.5")),
        );

    const applied =
      conditions.length === 0
        ? null
        : h.div.class("flex flex-wrap items-center gap-1.5").children(
            conditions.length > 1
              ? ChoiceSelect(h, {
                  key: "match",
                  label: "Match",
                  class: "w-auto min-w-0",
                  items: MATCHES,
                  value: conditionsOp,
                  onPick: (op) => FiltersMessage.PickedMatch({ conditionsOp: op }),
                })
              : null,
            keyedConditions(conditions).map(({ condition, index, key }) =>
              chip(condition, key, index),
            ),
          );

    return adds
      ? h.div.class("flex flex-wrap items-center gap-1.5").children(
          applied,
          ConditionPopover(h, {
            key: "add",
            props: { look: "condition" },
            onEmit: {
              Applied: ({ condition }) =>
                FiltersMessage.Changed({ conditions: [...conditions, condition] }),
            },
          }),
        )
      : h.div.class("contents").children(applied);
  },
});
