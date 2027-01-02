import type { Book } from "@reeve/contract";
import type { PricePoint } from "@reeve/contract/catalog";
import type { Unit } from "@reeve/contract/receipts";
import type { Html } from "effect/ui/html";
import { cn } from "@reeve/ui/cn";
import { ReceiptText, Unlink } from "@reeve/ui/icons";
import { Money } from "#books/components/Money";
import { day } from "#books/format";
import { RowMenu, SortHeader, TableHeader, TableRow } from "#components/table";
import { displayUnit, UNIT_LABELS } from "#receipts/measures";
import { AppRoute } from "#routes";
import type { PurchaseSort, PurchaseSortKey, StoreSlots } from "../prices.ts";
import { perUnit, StoreDot } from "./price-text.ts";

const DATE = "w-22 shrink-0 tabular-nums";

const STORE = "flex min-w-0 flex-1 items-center gap-2";

const KIND = "w-28 shrink-0 truncate @max-xl:hidden";

const QUANTITY = "flex w-18 shrink-0 justify-end tabular-nums @max-lg:hidden";

const PAID = "flex w-20 shrink-0 justify-end tabular-nums @max-lg:hidden";

const PER = "flex w-20 shrink-0 justify-end tabular-nums";

const OPTIONS = "flex w-6 shrink-0 justify-center";

const QUIET = "text-muted-foreground";

interface PurchasesHeaderOptions<M> {
  readonly sort: PurchaseSort;
  readonly onSort: (key: PurchaseSortKey) => M;
}

export const PurchasesHeader = <M>(
  h: Html.H<M>,
  shared: PurchasesHeaderOptions<M>,
  { kinds, unit }: Pick<PurchaseRowOptions<M>, "kinds" | "unit">,
) => {
  const last = { ...shared, end: true };
  return TableHeader(h).children(
    h.span.class(DATE).children(SortHeader(h, { ...shared, column: "date", label: "Date" })),
    h.span.class(STORE).children(SortHeader(h, { ...shared, column: "store", label: "Store" })),
    kinds ? h.span.class(KIND).children("Kind") : null,
    h.span
      .class(QUANTITY)
      .children(SortHeader(h, { ...last, column: "quantity", label: "Qty", title: "Quantity" })),
    h.span.class(PAID).children(
      SortHeader(h, {
        ...last,
        column: "paid",
        label: "Paid",
        title: "The line's total, before the receipt's tax and discounts",
      }),
    ),
    h.span
      .class(PER)
      .children(SortHeader(h, { ...last, column: "per", label: `Per ${displayUnit(unit).label}` })),
    h.span.class(OPTIONS),
  );
};

interface PurchaseRowOptions<M> {
  readonly book: Book;
  readonly point: PricePoint;
  readonly unit: Unit;
  readonly kinds: boolean;
  readonly slots: StoreSlots;
  readonly kind: string | undefined;
  readonly onUnassign: M;
}

export const PurchaseRow = <M>(h: Html.H<M>, options: PurchaseRowOptions<M>) => {
  const { book, kind, kinds, point, slots, unit } = options;
  const { lineId, lineTotal, payee, pricePerBase, quantity, receiptId } = point;
  const date = day(book, point.date);
  const href = AppRoute.Receipt.href({ params: { receipt: receiptId } });
  return TableRow(h, {
    key: lineId,
    children: [
      h.a
        .class(cn(DATE, "outline-none hover:underline focus-visible:underline"))
        .attrs({ href, "aria-label": `Receipt of ${date}` })
        .children(date),
      h.span
        .class(STORE)
        .attr("title", payee ?? undefined)
        .children(
          StoreDot(h, slots, point.payeeId),
          h.span.class("truncate").children(payee ?? "No store"),
        ),
      kinds ? h.span.class(cn(KIND, QUIET)).children(kind ?? "") : null,
      h.span
        .class(cn(QUANTITY, QUIET))
        .children(`${quantity}${point.unit === null ? "" : ` ${UNIT_LABELS[point.unit]}`}`),
      h.span.class(PAID).children(Money(h, book, { amount: lineTotal, tone: "none" })),
      h.span
        .class(PER)
        .children(
          pricePerBase === null
            ? h.span
                .class(QUIET)
                .attr(
                  "title",
                  "This line cannot be measured in the product's unit: give the product a size, or the line a unit.",
                )
                .children("No price")
            : perUnit(book, pricePerBase, unit),
        ),
      h.span.class(OPTIONS).children(
        RowMenu(h, {
          key: `menu-${lineId}`,
          label: `Purchase of ${date} options`,
          groups: [
            {
              id: "purchase",
              items: [
                { value: "open", label: "Open receipt", icon: ReceiptText, href },
                { value: "unassign", label: "Not this product", icon: Unlink },
              ],
            },
          ],
          onPick: (value) => (value === "unassign" ? options.onUnassign : undefined),
        }),
      ),
    ],
  });
};
