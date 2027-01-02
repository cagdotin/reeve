import type { Book } from "@reeve/contract";
import type { Unit } from "@reeve/contract/receipts";
import type { Html } from "effect/ui/html";
import { CHROME, seriesColor } from "@reeve/ui/charts/theme";
import { cn } from "@reeve/ui/cn";
import { money } from "#books/format";
import { displayUnit } from "#receipts/measures";
import { signedPercent, storeKey } from "../prices.ts";
import type { StoreSlots } from "../prices.ts";

export const perUnit = (book: Book, price: number, unit: Unit) =>
  money(book, Math.round(price * displayUnit(unit).factor));

export const UnitPrice = <M>(h: Html.H<M>, book: Book, price: number, unit: Unit) =>
  h.span
    .class("tabular-nums")
    .children(
      perUnit(book, price, unit),
      h.span
        .class("ms-1 font-sans text-xs text-muted-foreground")
        .children(`/ ${displayUnit(unit).label}`),
    );

export const PriceChange = <M>(h: Html.H<M>, percent: number, className?: string) =>
  h.span
    .class(
      cn(
        "tabular-nums",
        percent > 0 ? "text-destructive-foreground" : "text-success-foreground",
        className,
      ),
    )
    .children(signedPercent(percent));

export const StoreDot = <M>(h: Html.H<M>, slots: StoreSlots, payeeId: string | null) => {
  const slot = slots.get(storeKey(payeeId));
  return h.span
    .class("size-2 shrink-0 rounded-full")
    .attr("aria-hidden", "true")
    .style({ backgroundColor: slot === undefined ? CHROME.tick : seriesColor(slot) });
};
