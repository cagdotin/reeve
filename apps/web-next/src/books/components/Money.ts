import type { Book } from "@reeve/contract";
import type { Html } from "effect/ui/html";
import { cn } from "@reeve/ui-next/cn";
import { money } from "../format.ts";

export type MoneyTone = "sign" | "balance" | "none";

export interface MoneyOptions {
  readonly amount: number;
  readonly tone?: MoneyTone;
  readonly class?: string | undefined;
  readonly label?: string | undefined;
}

export const Money = <M>(
  h: Html.H<M>,
  book: Book,
  { amount, class: className, label, tone = "sign" }: MoneyOptions,
) => {
  const text = money(book, amount);

  return h.span
    .class(
      cn(
        "tabular-nums",
        tone !== "none" && amount < 0 && "text-destructive-foreground",
        tone === "balance" && amount > 0 && "text-success-foreground",
        tone === "balance" && amount === 0 && "text-muted-foreground",
        className,
      ),
    )
    .attr("aria-label", label === undefined ? undefined : `${label}: ${text}`)
    .children(text);
};
