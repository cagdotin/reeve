import { PersistedReportCondition } from "@reeve/contract/catalog";
import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { Icon } from "@reeve/ui-next/icon";
import { Filter, Plus } from "@reeve/ui-next/icons";
import { ControlledPopover } from "@reeve/ui-next/popover";
import { BLANK_CONDITION } from "../conditions.ts";
import { ConditionForm } from "./ConditionForm.ts";

const ConditionPopoverMessage = UiSchema.TaggedEnum({
  Opened: {},
  Closed: {},
  Applied: { condition: PersistedReportCondition },
});

export const ConditionPopoverEvents = UiSchema.TaggedEnum({
  Applied: { condition: PersistedReportCondition },
});

export const ConditionPopover = Html.component({
  name: "ConditionPopover",
  props: Schema.Struct({
    look: Schema.Literals(["filter", "condition", "chip"]),
    text: Schema.optional(Schema.String),
    condition: Schema.optional(PersistedReportCondition),
  }),
  model: Schema.Struct({ open: Schema.Boolean }),
  message: ConditionPopoverMessage,
  events: ConditionPopoverEvents,
  restore: false,
}).make({
  init: () => ({ open: false }),
  update: {
    Opened: ($) => $.evolve({ open: true }),
    Closed: ($) => $.evolve({ open: false }),
    Applied: ($, { condition }) =>
      $.evolve({ open: false }).emit(ConditionPopoverEvents.Applied({ condition })),
  },
  view: (h, { open }) => {
    const { condition = BLANK_CONDITION, look, text } = h.props;

    const element = () =>
      ({
        filter: () => Button(h, { variant: "ghost" }).children(Icon(h, Filter), "Filter"),
        condition: () => Button(h, { variant: "outline" }).children(Icon(h, Plus), "Condition"),
        chip: () =>
          h.button
            .class("h-full cursor-pointer px-2 hover:bg-accent")
            .attr("type", "button")
            .children(text ?? ""),
      })[look]();

    return ControlledPopover(h, {
      key: "condition",
      align: "start",
      class: "p-4",
      open,
      onOpen: ConditionPopoverMessage.Opened(),
      onClose: ConditionPopoverMessage.Closed(),
      trigger: (trigger) => trigger({ element: element() }),
      children: () => [
        ConditionForm(h, {
          props: { initial: condition },
          onEmit: {
            Applied: (event) => ConditionPopoverMessage.Applied(event),
            Cancelled: () => ConditionPopoverMessage.Closed(),
          },
        }),
      ],
    });
  },
});
