import type { Book } from "@reeve/contract";
import type { ListedReceipt, ReceiptSort, ReceiptSummary } from "@reeve/contract/catalog";
import type { Html } from "effect/ui/html";
import { Badge } from "@reeve/ui/badge";
import { cn } from "@reeve/ui/cn";
import { Icon } from "@reeve/ui/icon";
import { Check, ImageOff, Receipt, Store, Trash2 } from "@reeve/ui/icons";
import { Money } from "#books/components/Money";
import { day, money } from "#books/format";
import type { Sort } from "#components/insights";
import { RowMenu, SortHeader, TableHeader, TableRow } from "#components/table";
import { AppRoute } from "#routes";
import { standingOf } from "../progress.ts";
import type { Standing } from "../progress.ts";

const DATE = "w-22 shrink-0 tabular-nums @max-2xl:hidden";

const STORE = "min-w-0 flex-1";

const STATUS = "flex w-48 shrink-0 items-center gap-1 @max-2xl:hidden";

const PHOTO = "flex w-5 shrink-0 justify-center @max-2xl:hidden";

const TOTAL = "flex w-22 shrink-0 justify-end tabular-nums";

const OPTIONS = "relative z-10 flex w-6 shrink-0 justify-center";

const TONES: Record<Standing["tone"], string> = {
  warning: "text-warning-foreground",
  todo: "text-foreground",
  quiet: "text-muted-foreground",
  done: "text-muted-foreground",
};

interface ReceiptsHeaderOptions<M> {
  readonly sort: Sort<ReceiptSort>;
  readonly onSort: (key: ReceiptSort) => M;
}

export const ReceiptsHeader = <M>(h: Html.H<M>, shared: ReceiptsHeaderOptions<M>) =>
  TableHeader(h).children(
    h.span.class(DATE).children(SortHeader(h, { ...shared, column: "date", label: "Date" })),
    h.span.class(STORE).children(SortHeader(h, { ...shared, column: "store", label: "Store" })),
    h.span
      .class(STATUS)
      .children(SortHeader(h, { ...shared, column: "progress", label: "Status" })),
    h.span.class(PHOTO),
    h.span
      .class(TOTAL)
      .children(SortHeader(h, { ...shared, end: true, column: "total", label: "Total" })),
    h.span.class(OPTIONS),
  );

const DuplicateLink = <M>(h: Html.H<M>, [other]: ReceiptSummary["duplicates"]) =>
  other === undefined
    ? null
    : h.a
        .class(
          "relative z-10 shrink-0 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring",
        )
        .attrs({
          href: AppRoute.Receipt.href({ params: { receipt: other } }),
          title: "Another receipt has the same day and total. Open it.",
          "aria-label": "Possible duplicate: open the other receipt",
        })
        .children(Badge(h, { variant: "warning" }).children("Duplicate?"));

interface ReceiptRowOptions<M> {
  readonly book: Book;
  readonly receipt: ListedReceipt;
  readonly firstTransaction: string | null;
  readonly onDelete: M;
  readonly onStore: M;
}

export const ReceiptRow = <M>(h: Html.H<M>, options: ReceiptRowOptions<M>) => {
  const { book, firstTransaction, receipt } = options;
  const { duplicates, id, notes, payee, payeeId, photoCount, total } = receipt;
  const href = AppRoute.Receipt.href({ params: { receipt: id } });
  const standing = standingOf({
    receipt,
    firstTransaction,
    format: (amount) => money(book, amount),
  });
  const date = day(book, receipt.date);
  const tone = TONES[standing.tone];
  const picks = new Map([
    ["store", options.onStore],
    ["delete", options.onDelete],
  ]);

  return TableRow(h, {
    key: id,
    record: `receipt ${id}`,
    class: "@max-2xl:h-12",
    children: [
      h.span.class(DATE).children(date),
      h.span.class(STORE, "flex items-baseline gap-2 @max-2xl:grid @max-2xl:gap-0").children(
        h.span.class("flex min-w-0 items-baseline gap-2").children(
          h.a
            .class(
              "truncate outline-none after:absolute after:inset-0 hover:underline focus-visible:underline",
            )
            .attr("href", href)
            .children(payee ?? h.span.class("text-muted-foreground").children("No store")),
          DuplicateLink(h, duplicates),
        ),
        h.span
          .class("truncate text-xs text-muted-foreground tabular-nums @2xl:hidden")
          .children(`${date} · `, h.span.class(tone).children(standing.label)),
        notes === null
          ? null
          : h.span
              .class("min-w-0 flex-1 truncate text-xs text-muted-foreground @max-3xl:hidden")
              .children(notes),
      ),
      h.span
        .class(cn(STATUS, tone))
        .children(
          standing.tone === "done" ? Icon(h, Check, "size-3.5 shrink-0 text-success") : null,
          h.span.class("truncate").children(standing.label),
        ),
      h.span.class(PHOTO).children(
        photoCount === 0
          ? h.span
              .class("text-muted-foreground/60")
              .attrs({ role: "img", "aria-label": "No photo", title: "No photo" })
              .children(Icon(h, ImageOff, "size-3.5"))
          : null,
      ),
      h.span.class(TOTAL).children(Money(h, book, { amount: total, tone: "none" })),
      h.span.class(OPTIONS).children(
        RowMenu(h, {
          key: `menu-${id}`,
          label: `Options for ${payee ?? "no store"}, ${date}`,
          groups: [
            {
              id: "open",
              items: [
                { value: "open", label: "Open receipt", icon: Receipt, href },
                ...(payeeId === null
                  ? []
                  : [{ value: "store", label: "Only this store", icon: Store }]),
              ],
            },
            {
              id: "delete",
              separated: true,
              items: [{ value: "delete", label: "Delete…", icon: Trash2, danger: true }],
            },
          ],
          onPick: (value) => picks.get(value),
        }),
      ),
    ],
  });
};
