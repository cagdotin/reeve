import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { Checkbox } from "@reeve/ui/checkbox";
import { cn } from "@reeve/ui/cn";
import { surfaceClass } from "@reeve/ui/surface";
import type { ReportMode } from "../custom.ts";
import { graphOf, INTERVALS, MODES, SORTS, splitsFor, typesFor } from "../custom-options.ts";
import type { CustomChangeMeta, CustomMeta } from "../custom-options.ts";
import { pickFrom } from "./pick-from.ts";

interface CustomOptionsProps<M> {
  readonly settings: CustomMeta;
  readonly onChange: (change: CustomChangeMeta) => M;
  readonly onMode: (mode: ReportMode) => M;
}

const row = <M, R>(h: Html.H<M>, label: string, control: View.Content<M, R>) =>
  h.div
    .key(label)
    .class("grid grid-cols-[4.5rem_1fr] items-center gap-2 text-sm")
    .children(h.span.class("text-muted-foreground").children(label), control);

const TOGGLES = [
  { key: "showHiddenCategories", label: "Show hidden categories" },
  { key: "showEmpty", label: "Show empty rows" },
  { key: "showOffBudget", label: "Show off budget" },
  { key: "showUncategorized", label: "Show uncategorized" },
  { key: "trimIntervals", label: "Trim intervals" },
  { key: "includeCurrentInterval", label: "Include current interval" },
] as const;

const isIdle = (settings: CustomMeta, key: (typeof TOGGLES)[number]["key"]) =>
  (key === "trimIntervals" && settings.mode !== "time") ||
  (key === "includeCurrentInterval" && settings.isDateStatic);

export const CustomOptions = <M>(
  h: Html.H<M>,
  { onChange, onMode, settings }: CustomOptionsProps<M>,
) => {
  const sorts = settings.mode === "total" && graphOf(settings) !== "AreaGraph";
  return h.div.class(surfaceClass("card", "grid content-start gap-3 p-3")).children(
    row(
      h,
      "Mode",
      pickFrom(h, {
        label: "Mode",
        class: "w-full",
        items: MODES,
        value: settings.mode,
        onPick: onMode,
      }),
    ),
    row(
      h,
      "Split",
      pickFrom(h, {
        label: "Split",
        class: "w-full",
        items: splitsFor(settings),
        value: settings.groupBy,
        onPick: (groupBy) => onChange({ groupBy }),
      }),
    ),
    row(
      h,
      "Type",
      pickFrom(h, {
        label: "Type",
        class: "w-full",
        items: typesFor(settings),
        value: settings.balanceType,
        onPick: (balanceType) => onChange({ balanceType }),
      }),
    ),
    row(
      h,
      "Interval",
      pickFrom(h, {
        label: "Interval",
        class: "w-full",
        items: INTERVALS,
        value: settings.interval,
        onPick: (interval) => onChange({ interval }),
      }),
    ),
    sorts
      ? row(
          h,
          "Sort",
          pickFrom(h, {
            label: "Sort",
            class: "w-full",
            items: SORTS,
            value: settings.sortBy,
            onPick: (sortBy) => onChange({ sortBy }),
          }),
        )
      : null,
    h.div.class("grid gap-2 border-t pt-3").children(
      TOGGLES.map(({ key, label }) => {
        const disabled = isIdle(settings, key);
        return h.label
          .key(key)
          .class(cn("flex items-center gap-2 text-sm", disabled && "opacity-50"))
          .children(
            Checkbox(h, {
              key,
              checked: settings[key],
              disabled,
              onToggle: (checked) => onChange({ [key]: checked }),
            }),
            label,
          );
      }),
    ),
  );
};
