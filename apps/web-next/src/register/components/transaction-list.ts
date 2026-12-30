import type { Book, RegisterRow } from "@reeve/contract";
import type { Html } from "effect/ui/html";
import { cn } from "@reeve/ui-next/cn";
import { Icon } from "@reeve/ui-next/icon";
import { CircleCheck, Lock } from "@reeve/ui-next/icons";
import { day, money } from "#books/format";
import { byDay } from "../lines.ts";
import { lineOf } from "../phone-line.ts";

const ITEM = "flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left";

const standing = <M>(h: Html.H<M>, { cleared, reconciled }: RegisterRow) => {
  if (!cleared && !reconciled) {
    return h.span.class("size-3.5");
  }

  return h.span
    .class("flex")
    .attrs({ role: "img", "aria-label": reconciled ? "Reconciled" : "Cleared" })
    .children(Icon(h, reconciled ? Lock : CircleCheck, "size-3.5 text-success-foreground"));
};

const itemContent = <M>(h: Html.H<M>, book: Book, row: RegisterRow, severalAccounts: boolean) => {
  const { detail, title, what } = lineOf(row, severalAccounts);
  const named = title === what;

  return [
    h.span
      .class("flex min-w-0 flex-1 flex-col gap-0.5")
      .children(
        h.span.class("truncate text-[15px]").children(title),
        h.span
          .class("flex min-w-0 items-center gap-1 text-xs text-muted-foreground")
          .children(
            named
              ? null
              : h.span
                  .class(cn("truncate", what === null && "text-warning-foreground"))
                  .children(what ?? "Uncategorized"),
            detail === ""
              ? null
              : h.span.class("truncate").children(`${named ? "" : "· "}${detail}`),
          ),
      ),
    h.span
      .class("flex shrink-0 items-center gap-1.5")
      .children(
        h.span
          .class(cn("text-[15px] tabular-nums", row.amount > 0 && "text-success-foreground"))
          .children(money(book, row.amount)),
        standing(h, row),
      ),
  ];
};

export interface TransactionListOptions<M> {
  readonly book: Book;
  readonly rows: readonly RegisterRow[];
  readonly severalAccounts: boolean;
  readonly onOpen?: (row: RegisterRow) => M;
}

export const TransactionList = <M>(h: Html.H<M>, options: TransactionListOptions<M>) => {
  const { book, onOpen, rows, severalAccounts } = options;

  return h.ul
    .class("flex flex-col")
    .attr("aria-label", "Transactions")
    .children(
      byDay(rows).flatMap((group) => [
        h.li
          .key(group.name)
          .class(
            "sticky top-(--sticky-top) z-10 border-b bg-background px-4 py-1 text-xs font-medium text-muted-foreground backdrop-blur-sm",
          )
          .children(day(book, group.name)),
        ...group.rows.map((row) => {
          const content = itemContent(h, book, row, severalAccounts);

          return h.li
            .key(row.postingId)
            .class("border-b")
            .children(
              onOpen === undefined
                ? h.div.class(ITEM).children(content)
                : h.button
                    .class(
                      cn(
                        ITEM,
                        "cursor-pointer outline-none active:bg-muted/60 focus-visible:bg-muted/60",
                      ),
                    )
                    .attr("type", "button")
                    .on("click", onOpen(row))
                    .children(content),
            );
        }),
      ]),
    );
};
