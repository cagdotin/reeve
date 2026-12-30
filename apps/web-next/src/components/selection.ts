import type { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { Icon } from "@reeve/ui-next/icon";
import { Trash2 } from "@reeve/ui-next/icons";
import { TextInput } from "@reeve/ui-next/input";
import type { CustomDates } from "./insights.ts";

export const SelectedCount = <M>(h: Html.H<M>, count: number) =>
  h.span
    .key("selected")
    .class("ms-2 text-[13px] text-muted-foreground")
    .children(`${count} selected`);

export const DeleteSelected = <M>(h: Html.H<M>, onDelete: M) =>
  Button(h, { variant: "ghost", class: "text-destructive-foreground" })
    .key("delete-selected")
    .on("click", onDelete)
    .children(Icon(h, Trash2), "Delete…");

export interface DateSpanOptions<M> {
  readonly dates: CustomDates;
  readonly onDates: (dates: CustomDates) => M;
}

export const DateSpan = <M>(h: Html.H<M>, { dates, onDates }: DateSpanOptions<M>) =>
  h.div.class("contents").children(
    TextInput(h, {
      type: "date",
      label: "From",
      class: "w-36",
      value: dates.from,
      onUpdate: (from) => onDates({ ...dates, from }),
    }),
    TextInput(h, {
      type: "date",
      label: "To",
      class: "w-36",
      value: dates.to,
      onUpdate: (to) => onDates({ ...dates, to }),
    }),
  );
