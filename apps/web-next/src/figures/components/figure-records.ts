import type { Book, FigureRecords, RegisterRow } from "@reeve/contract";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { ButtonLink } from "@reeve/ui-next/button";
import { cn } from "@reeve/ui-next/cn";
import { day, money } from "#books/format";
import { counterpartName, flowOf } from "../records.ts";
import type { FlowTone } from "../records.ts";

const FLOWS = {
  in: "bg-success",
  out: "bg-[#7b84e0]",
  transfer: "bg-muted-foreground/40",
};

export const FlowBar = <M>(h: Html.H<M>, tone: FlowTone) =>
  h.span.class(cn("h-4 w-[3px] shrink-0 rounded-full", FLOWS[tone])).attr("aria-hidden", "true");

export interface FigureRecordsOptions<M> {
  readonly book: Book;
  readonly records: FigureRecords;
  readonly summary: View.Content<M>;
  readonly registerHref: string | null;
  readonly onOpen: (row: RegisterRow) => M;
}

const record = <M>(
  h: Html.H<M>,
  { counted, row }: FigureRecords["rows"][number],
  { book, onOpen }: FigureRecordsOptions<M>,
) =>
  h.li
    .key(row.postingId)
    .class("border-b last:border-b-0")
    .children(
      h.button
        .class(
          "flex min-h-11 w-full cursor-pointer items-center gap-3 px-4 py-1.5 text-left text-[13px] outline-none hover:bg-row-hover focus-visible:bg-row-hover focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
        )
        .attr("type", "button")
        .on("click", onOpen(row))
        .children(
          FlowBar(h, flowOf(row, counted)),
          h.span
            .class("flex min-w-0 flex-1 flex-col")
            .children(
              h.span.class("truncate font-medium").children(row.payee ?? row.accountName),
              h.span
                .class("truncate text-xs text-muted-foreground")
                .children(`${day(book, row.date)} · ${row.accountName} · ${counterpartName(row)}`),
            ),
          h.span
            .class("flex flex-col items-end tabular-nums")
            .children(
              h.span
                .class(cn(counted > 0 && "text-success-foreground"))
                .children(money(book, counted)),
              counted === row.amount
                ? null
                : h.span
                    .class("text-xs text-muted-foreground")
                    .children(`of ${money(book, row.amount)} split`),
            ),
        ),
    );

export const FigureRecordsList = <M>(h: Html.H<M>, options: FigureRecordsOptions<M>) => {
  const { records, registerHref, summary } = options;

  return h.div.class("flex flex-col gap-4").children(
    h.p.class("text-sm text-muted-foreground").children(summary),
    records.rows.length === 0
      ? h.p.class("text-sm text-muted-foreground").children("No transactions.")
      : h.ul
          .class("-mx-4 border-y")
          .attr("aria-label", "Transactions")
          .children(records.rows.map((each) => record(h, each, options))),
    registerHref === null
      ? null
      : ButtonLink(h, registerHref, { variant: "outline", class: "self-start" }).children(
          "Open in register",
        ),
  );
};
