import type { Book } from "@reeve/contract";
import type { ReceiptSort, ReceiptStatus, ReceiptSummary } from "@reeve/contract/catalog";
import type { Html } from "effect/ui/html";
import { Badge } from "@reeve/ui/badge";
import { Pressable } from "@reeve/ui/button";
import { seriesColor } from "@reeve/ui/charts/theme";
import { cn } from "@reeve/ui/cn";
import { Icon } from "@reeve/ui/icon";
import { Check, Image, Receipt, Store, Trash2 } from "@reeve/ui/icons";
import { Tooltip } from "@reeve/ui/tooltip";
import { Money } from "#books/components/Money";
import { day, money } from "#books/format";
import type { Sort } from "#components/insights";
import { RowMenu, SortHeader, TableHeader, TableRow } from "#components/table";
import { AppRoute } from "#routes";
import { nextStep, STEPS, statusWords } from "../progress.ts";

const DATE = "w-22 shrink-0 tabular-nums @max-md:hidden";

const STORE = "min-w-0 flex-1";

const NEXT = "flex w-36 shrink-0 items-center gap-1 truncate @max-3xl:hidden";

const PROGRESS = "flex w-14 shrink-0 items-center";

const LINES = "flex w-12 shrink-0 justify-end tabular-nums @max-2xl:hidden";

const TOTAL = "flex w-22 shrink-0 justify-end tabular-nums";

const PHOTO = "flex w-5 shrink-0 justify-center @max-2xl:hidden";

const OPTIONS = "relative z-10 flex w-6 shrink-0 justify-center";

interface ReceiptsHeaderOptions<M> {
  readonly sort: Sort<ReceiptSort>;
  readonly onSort: (key: ReceiptSort) => M;
}

export const ReceiptsHeader = <M>(h: Html.H<M>, shared: ReceiptsHeaderOptions<M>) =>
  TableHeader(h).children(
    h.span.class(DATE).children(SortHeader(h, { ...shared, column: "date", label: "Date" })),
    h.span.class(STORE).children(SortHeader(h, { ...shared, column: "store", label: "Store" })),
    h.span.class(NEXT).children("What's left"),
    h.span.class(PROGRESS).children(
      SortHeader(h, {
        ...shared,
        column: "progress",
        label: "Steps",
        title: "How far each receipt has come",
      }),
    ),
    h.span
      .class(LINES)
      .children(SortHeader(h, { ...shared, end: true, column: "lines", label: "Lines" })),
    h.span
      .class(TOTAL)
      .children(SortHeader(h, { ...shared, end: true, column: "total", label: "Total" })),
    h.span.class(PHOTO),
    h.span.class(OPTIONS),
  );

const Progress = <M>(h: Html.H<M>, key: string, status: ReceiptStatus) => {
  const words = statusWords(status);
  return Tooltip(h, {
    key,
    text: words,
    view: (trigger) =>
      trigger(
        Pressable(
          h,
          "bare",
          "relative z-10 flex h-5 cursor-default items-center gap-0.5 rounded-sm",
        ).attrs({ "aria-label": words.join(", ") }),
      ).children(
        STEPS.map(({ flag, stage }) =>
          h.span
            .key(stage)
            .class(cn("h-1.5 w-2.5 rounded-full", !status[flag] && "bg-muted-foreground/25"))
            .style({ backgroundColor: status[flag] && seriesColor(0) }),
        ),
      ),
  });
};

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
  readonly receipt: ReceiptSummary;
  readonly onDelete: M;
  readonly onStore: M;
}

export const ReceiptRow = <M>(h: Html.H<M>, options: ReceiptRowOptions<M>) => {
  const { book, receipt } = options;
  const { duplicates, id, notes, payee, payeeId, photoCount, status, total } = receipt;
  const href = AppRoute.Receipt.href({ params: { receipt: id } });
  const next = nextStep(status, total, (amount) => money(book, amount));
  const date = day(book, receipt.date);
  const photos = photoCount === 1 ? "Has a photo" : `Has ${photoCount} photos`;
  const picks = new Map([
    ["store", options.onStore],
    ["delete", options.onDelete],
  ]);

  return TableRow(h, {
    key: id,
    class: "@max-md:h-11",
    children: [
      h.span.class(DATE).children(date),
      h.span.class(STORE, "flex items-baseline gap-2 @max-md:grid @max-md:gap-0").children(
        h.span.class("flex min-w-0 items-baseline gap-2").children(
          h.a
            .class(
              "truncate outline-none after:absolute after:inset-0 hover:underline focus-visible:underline",
            )
            .attr("href", href)
            .children(payee ?? h.span.class("text-muted-foreground").children("No store")),
          DuplicateLink(h, duplicates),
        ),
        h.span.class("text-xs text-muted-foreground tabular-nums @md:hidden").children(date),
        notes === null
          ? null
          : h.span
              .class("min-w-0 truncate text-xs text-muted-foreground @max-3xl:hidden")
              .children(notes),
      ),
      h.span
        .class(
          cn(
            NEXT,
            next.stage === "finished" && "text-muted-foreground",
            next.stage === "balance" && status.lineCount > 0 && "text-warning-foreground",
          ),
        )
        .attr("title", next.detail)
        .children(
          next.stage === "finished" ? Icon(h, Check, "size-3.5 shrink-0 text-success") : null,
          h.span.class("truncate").children(next.label),
        ),
      h.span.class(PROGRESS).children(Progress(h, `steps-${id}`, status)),
      h.span.class(LINES, "text-muted-foreground").children(String(status.lineCount)),
      h.span.class(TOTAL).children(Money(h, book, { amount: total, tone: "none" })),
      h.span.class(PHOTO).children(
        photoCount === 0
          ? null
          : h.span
              .class("text-muted-foreground")
              .attrs({ role: "img", "aria-label": photos })
              .children(Icon(h, Image, "size-3.5")),
      ),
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
