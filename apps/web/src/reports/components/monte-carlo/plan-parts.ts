import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { Button } from "@reeve/ui/button";
import { Checkbox } from "@reeve/ui/checkbox";
import { Icon } from "@reeve/ui/icon";
import { Plus, X } from "@reeve/ui/icons";
import { ScrollArea } from "@reeve/ui/scroll-area";
import { surfaceClass } from "@reeve/ui/surface";
import { AmountInput } from "#books/components/AmountInput";
import type { Plan, PlanEditValue } from "../../monte-carlo/plan.ts";
import type { NumberRule } from "../../monte-carlo/typed-number.ts";
import { NameField } from "./NameField.ts";
import { NumberField } from "./NumberField.ts";

export interface PlanOptions<M> {
  readonly plan: Plan;
  readonly onEdit: (edit: PlanEditValue) => M;
}

interface FieldOptions extends Omit<NumberRule, "nullable" | "value"> {
  readonly key: string;
  readonly label: string;
  readonly placeholder?: string;
  readonly disabled?: boolean;
  readonly class?: string;
}

interface Committing<M, Value> extends FieldOptions {
  readonly value: Value;
  readonly onCommit: (value: Value) => M;
}

export const NumberInput = <M>(h: Html.H<M>, { key, onCommit, ...props }: Committing<M, number>) =>
  NumberField(h, {
    key,
    props,
    onEmit: { Committed: ({ value }) => (value === null ? undefined : onCommit(value)) },
  });

export const OptionalNumberInput = <M>(
  h: Html.H<M>,
  { key, onCommit, ...props }: Committing<M, number | null>,
) =>
  NumberField(h, {
    key,
    props: { ...props, nullable: true },
    onEmit: { Committed: ({ value }) => onCommit(value) },
  });

const PERCENT = 100;

export const PercentInput = <M>(h: Html.H<M>, options: Committing<M, number>) =>
  NumberInput(h, { min: 0, max: PERCENT, class: "w-16", ...options, scale: PERCENT });

const OLDEST = 150;

export const AgeInput = <M>(h: Html.H<M>, options: Committing<M, number | null>) =>
  OptionalNumberInput(h, { class: "w-16", ...options, min: 0, max: OLDEST, whole: true });

export const AgeRange = <M>(
  h: Html.H<M>,
  options: {
    readonly id: string;
    readonly label: string;
    readonly from: number | null;
    readonly to: number | null;
    readonly onCommit: (change: {
      readonly fromAge?: number | null;
      readonly toAge?: number | null;
    }) => M;
  },
) => {
  const { from, id, label, onCommit, to } = options;
  return h.span.class("flex items-center gap-1").children(
    AgeInput(h, {
      key: `${id}:from`,
      label: `${label} from age`,
      placeholder: "Now",
      value: from,
      onCommit: (fromAge) => onCommit({ fromAge }),
    }),
    h.span.class("text-muted-foreground").children("to"),
    AgeInput(h, {
      key: `${id}:to`,
      label: `${label} to age`,
      placeholder: "End",
      value: to,
      onCommit: (toAge) => onCommit({ toAge }),
    }),
  );
};

export const NameInput = <M>(
  h: Html.H<M>,
  {
    key,
    onCommit,
    ...props
  }: Pick<Committing<M, string>, "key" | "label" | "value" | "onCommit"> & {
    readonly placeholder: string;
  },
) => NameField(h, { key, props, onEmit: { Committed: ({ name }) => onCommit(name) } });

export const MoneyInput = <M>(
  h: Html.H<M>,
  {
    key,
    onCommit,
    ...props
  }: Pick<Committing<M, number>, "key" | "label" | "value" | "disabled" | "onCommit">,
) =>
  AmountInput(h, {
    key,
    props: { ...props, class: "h-8 sm:h-8 w-32 border-input bg-background" },
    onEmit: { Committed: ({ amount }) => onCommit(Math.max(0, amount)) },
  });

export const LabeledCheck = <M>(
  h: Html.H<M>,
  options: {
    readonly label: string;
    readonly checked: boolean;
    readonly onToggle: (checked: boolean) => M;
  },
) =>
  h.label
    .key(options.label)
    .class("flex items-center gap-2 text-sm")
    .children(Checkbox(h, { key: options.label, ...options }), options.label);

export const Captioned = <M, R>(h: Html.H<M>, label: string, control: View.Content<M, R>) =>
  h.div
    .key(label)
    .class("grid gap-1")
    .children(h.span.class("text-xs text-muted-foreground").children(label), control);

const HEADING = "text-xs font-medium tracking-wide text-muted-foreground uppercase";

export const PlanHeading = <M>(h: Html.H<M>, title: string) => h.h3.class(HEADING).children(title);

export const Group = <M, C extends View.Children<M>>(h: Html.H<M>, title: string, children: C) =>
  h.div
    .key(title)
    .class("grid gap-2")
    .children(
      PlanHeading(h, title),
      h.div.class("flex flex-wrap items-end gap-4").children(children),
    );

export const EntryTable = <M, C extends View.Children<M>>(
  h: Html.H<M>,
  columns: readonly string[],
  rows: C,
) =>
  ScrollArea(h, { class: surfaceClass("inset", "min-w-0") }).children(
    h.table
      .class("w-full text-sm")
      .children(
        h.thead
          .class("bg-muted/60 text-xs text-muted-foreground")
          .children(
            h.tr.children(
              columns.map((label) =>
                h.th
                  .key(label)
                  .class("h-8 px-2 text-left font-normal whitespace-nowrap")
                  .children(label),
              ),
            ),
          ),
        h.tbody.class("[&_td]:px-2 [&_td]:py-1.5 [&_tr]:border-t").children(rows),
      ),
  );

export const RemoveButton = <M>(h: Html.H<M>, label: string, message: M) =>
  Button(h, { variant: "ghost", size: "icon" })
    .attr("aria-label", `Remove ${label}`)
    .on("click", message)
    .children(Icon(h, X));

export const AddButton = <M>(h: Html.H<M>, label: string, message: M) =>
  Button(h, { variant: "outline", class: "justify-self-start" })
    .on("click", message)
    .children(Icon(h, Plus), label);
