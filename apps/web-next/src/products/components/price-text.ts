import type { Book } from "@reeve/contract";
import type { Unit } from "@reeve/contract/receipts";
import type { Html } from "effect/ui/html";
import { cn } from "@reeve/ui-next/cn";
import { money } from "#books/format";
import { displayUnit } from "#receipts/measures";
import { signedPercent } from "../prices.ts";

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
