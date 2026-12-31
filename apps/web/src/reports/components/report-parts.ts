import type { Book } from "@reeve/contract";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { cn } from "@reeve/ui/cn";
import { ScrollArea } from "@reeve/ui/scroll-area";
import { surfaceClass } from "@reeve/ui/surface";
import { money } from "#books/format";
import { summaryText } from "../summary.ts";

export type MoneyTone = "sign" | "balance" | "none";

const toneOf = (amount: number, tone: MoneyTone) => {
  if (tone !== "none" && amount < 0) {
    return "text-destructive-foreground";
  }
  if (tone !== "balance") {
    return "";
  }
  return amount > 0 ? "text-success-foreground" : "text-muted-foreground";
};

interface MoneyLook {
  readonly tone?: MoneyTone;
  readonly class?: string;
}

export const Amount = <M>(
  h: Html.H<M>,
  book: Book,
  amount: number,
  { class: className, tone = "sign" }: MoneyLook = {},
) =>
  h.span.class(cn("tabular-nums", toneOf(amount, tone), className)).children(money(book, amount));

export const Figure = <M, R = never>(
  h: Html.H<M>,
  label: string,
  content: View.Content<M, R> | string,
) =>
  h.div
    .key(label)
    .class("grid gap-0.5")
    .children(
      h.span.class("text-xs text-muted-foreground").children(label),
      h.span.class("text-lg font-semibold").children(content),
    );

export const Stack = <M>(h: Html.H<M>) => h.div.class("grid grid-cols-[minmax(0,1fr)] gap-5");

export const Prose = <M>(h: Html.H<M>) =>
  h.div.class("grid max-w-prose gap-2 text-sm text-muted-foreground");

export const Term = <M>(h: Html.H<M>, text: string) =>
  h.strong.class("text-foreground").children(text);

export const Figures = <M>(h: Html.H<M>) => h.div.class("flex flex-wrap items-end gap-8");

export const MoneyFigure = <M>(
  h: Html.H<M>,
  book: Book,
  label: string,
  amount: number,
  { class: className, tone = "none" }: MoneyLook = {},
) => Figure(h, label, Amount(h, book, amount, { tone, class: cn("font-sans", className) }));

export const HEADLINE = "text-2xl";

interface ColumnHead {
  readonly key?: string;
  readonly label: string;
  readonly class?: string;
}

interface TextColumn<M, Row> extends ColumnHead {
  readonly value: (row: Row) => View.Content<M> | string;
  readonly end?: boolean;
}

export interface MoneyColumn<Row> extends ColumnHead {
  readonly money: (row: Row) => number;
  readonly tone?: MoneyTone;
}

export type Column<M, Row> = TextColumn<M, Row> | MoneyColumn<Row>;

interface DataTableOptions<M, Row> {
  readonly book: Book;
  readonly columns: readonly Column<M, Row>[];
  readonly rows: readonly Row[];
  readonly rowKey: (row: Row) => string;
  readonly footer?: Row;
}

const CELL = "h-8 px-3 whitespace-nowrap";

const END = "text-right tabular-nums";

const isEnd = <M, Row>(column: Column<M, Row>) => "money" in column || column.end === true;

export const DataTable = <M, Row>(
  h: Html.H<M>,
  { book, columns, footer, rowKey, rows }: DataTableOptions<M, Row>,
) => {
  const cells = (row: Row) =>
    columns.map((column) =>
      h.td
        .key(column.key ?? column.label)
        .class(cn(CELL, isEnd(column) && END, column.class))
        .children(
          "money" in column
            ? Amount(h, book, column.money(row), { tone: column.tone ?? "sign" })
            : column.value(row),
        ),
    );

  return ScrollArea(h, { class: surfaceClass("inset", "h-auto") }).children(
    h.table.class("w-full text-sm").children(
      h.thead.class("bg-muted/60 text-xs text-muted-foreground").children(
        h.tr.children(
          columns.map((column) =>
            h.th
              .key(column.key ?? column.label)
              .class(
                cn(
                  "h-8 px-3 font-normal whitespace-nowrap",
                  isEnd(column) ? "text-right" : "text-left",
                ),
              )
              .children(column.label),
          ),
        ),
      ),
      h.tbody.children(
        rows.map((row) =>
          h.tr.key(rowKey(row)).class("border-t hover:bg-row-hover").children(cells(row)),
        ),
      ),
      footer === undefined
        ? null
        : h.tfoot.children(h.tr.class("border-t bg-muted/40 font-medium").children(cells(footer))),
    ),
  );
};

const HEADLINE_SIZE = 28;

export const SummaryValue = <M>(
  h: Html.H<M>,
  options: {
    readonly book: Book;
    readonly value: number;
    readonly percentage: boolean;
    readonly size?: number;
  },
) =>
  h.span
    .class(cn("leading-tight font-semibold", options.value < 0 && "text-destructive-foreground"))
    .style({ fontSize: `${options.size ?? HEADLINE_SIZE}px` })
    .children(summaryText(options.book, options.value, options.percentage));
