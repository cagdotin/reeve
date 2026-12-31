import type { Html } from "effect/ui/html";
import { Button } from "@reeve/ui/button";
import { Icon } from "@reeve/ui/icon";
import { Settings2 } from "@reeve/ui/icons";
import { Menu } from "@reeve/ui/menu";
import type { HeldCondition } from "../conditions.ts";
import type { TimeFrame } from "../frames.ts";
import type { ConditionsOp } from "../inputs.ts";
import { AppliedFilters } from "./AppliedFilters.ts";
import { ConditionPopover } from "./ConditionPopover.ts";
import { TimeFramePicker } from "./TimeFramePicker.ts";

interface HeldFilters {
  readonly conditions?: readonly HeldCondition[];
  readonly conditionsOp?: ConditionsOp;
}

export const RangePicker = <M>(
  h: Html.H<M>,
  options: {
    readonly frame: TimeFrame;
    readonly latest?: string;
    readonly onChange: (change: { readonly timeFrame: TimeFrame }) => M;
  },
) =>
  TimeFramePicker(h, {
    key: "range",
    props: {
      frame: options.frame,
      ...(options.latest !== undefined && { latest: options.latest }),
    },
    onEmit: { Picked: ({ frame }) => options.onChange({ timeFrame: frame }) },
  });

export const FilterButton = <M>(
  h: Html.H<M>,
  { conditions = [] }: HeldFilters,
  onChange: (change: { readonly conditions: readonly HeldCondition[] }) => M,
  key = "filter",
) =>
  ConditionPopover(h, {
    key,
    props: { look: "filter" },
    onEmit: { Applied: ({ condition }) => onChange({ conditions: [...conditions, condition] }) },
  });

export const Filters = <M>(
  h: Html.H<M>,
  { conditions, conditionsOp }: HeldFilters,
  onChange: (change: Required<HeldFilters>) => M,
  { adds = false, key = "filters" }: { readonly adds?: boolean; readonly key?: string } = {},
) =>
  AppliedFilters(h, {
    key,
    props: { conditions, conditionsOp, adds },
    onEmit: {
      Changed: (changed) =>
        onChange({ conditions: changed.conditions, conditionsOp: changed.conditionsOp }),
    },
  });

interface Option<Change> {
  readonly label: string;
  readonly checked: boolean;
  readonly change: Change;
}

export const OptionsMenu = <M, Change>(
  h: Html.H<M>,
  options: readonly Option<Change>[],
  onChange: (change: Change) => M,
) =>
  Menu(h, {
    key: "options",
    align: "end",
    groups: [
      {
        id: "options",
        items: options.map(({ checked, label }) => ({
          value: label,
          label,
          kind: "check",
          checked,
        })),
      },
    ],
    onPick: (value) => {
      const option = options.find(({ label }) => label === value);
      return option === undefined ? undefined : onChange(option.change);
    },
    trigger: (trigger) =>
      trigger({
        element: Button(h, { variant: "outline" }).children(Icon(h, Settings2), "Options"),
      }),
  });
