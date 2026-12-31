import type { Book } from "@reeve/contract";
import type { Html } from "effect/ui/html";
import { Badge } from "@reeve/ui/badge";
import { day, money, parseMoney } from "#books/format";
import { weekdayDay } from "../days.ts";
import { monthlyCost } from "../form.ts";
import type { ScheduleFields } from "../form.ts";

interface DatesPreviewOptions {
  readonly book: Book;
  readonly fields: ScheduleFields;
  readonly today: string;
  readonly preview: { readonly description: string; readonly dates: readonly string[] } | null;
}

const Recurring = <M>(h: Html.H<M>, { book, fields, preview }: DatesPreviewOptions) => {
  const cost = monthlyCost(fields, (text) => parseMoney(book, text));
  return h.div.class("contents").children(
    h.p
      .class("flex flex-wrap justify-between gap-x-3")
      .children(
        h.span.class("font-medium").children(preview?.description),
        cost === null
          ? null
          : h.span
              .class("text-muted-foreground tabular-nums")
              .children(`${money(book, cost)} a month`),
      ),
    h.ul
      .class("flex flex-wrap gap-1.5")
      .attr("aria-label", "Next dates")
      .children(
        (preview?.dates ?? []).map((date) =>
          h.li
            .key(date)
            .class("flex")
            .children(
              Badge(h, { variant: "outline", class: "px-1.5 font-normal tabular-nums" })
                .attr("title", day(book, date))
                .children(weekdayDay(date)),
            ),
        ),
        preview?.dates.length === 0
          ? h.li.class("text-muted-foreground").children("No more dates: it has ended.")
          : null,
      ),
  );
};

const Once = <M>(h: Html.H<M>, { book, fields: { date }, today }: DatesPreviewOptions) =>
  h.p.children(
    h.span.class("font-medium").children(`Once, on ${day(book, date)}.`),
    " ",
    date < today
      ? h.span
          .class("text-muted-foreground")
          .children("That has passed, so it shows as missed until a transaction is linked.")
      : null,
  );

export const DatesPreview = <M>(h: Html.H<M>, options: DatesPreviewOptions) => {
  const { date, repeats } = options.fields;
  return h.div
    .class("grid gap-1.5 rounded-lg bg-muted/50 p-3 text-xs")
    .attr("aria-live", "polite")
    .children(
      repeats ? Recurring(h, options) : null,
      !repeats && date !== "" ? Once(h, options) : null,
    );
};
