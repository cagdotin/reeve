import type { Book, BudgetCategoryMonth } from "@reeve/contract";
import type { Html } from "effect/ui/html";
import { cn } from "@reeve/ui-next/cn";
import { money } from "#books/format";

const toneOf = (balance: number, goal: number | null) => {
  if (balance < 0) {
    return "bg-destructive/10 text-destructive-foreground";
  }

  if (goal !== null && balance < goal) {
    return "bg-warning/10 text-warning-foreground";
  }

  return balance === 0 ? "text-muted-foreground" : "bg-success/10 text-success-foreground";
};

export const BalancePill = <M>(
  h: Html.H<M>,
  book: Book,
  { balance, carryover, goal }: Pick<BudgetCategoryMonth, "balance" | "carryover" | "goal">,
) =>
  h.span
    .class("flex items-center gap-1")
    .children(
      h.span
        .class(cn("rounded-md px-1.5 text-[13px] tabular-nums", toneOf(balance, goal)))
        .children(money(book, balance)),
      carryover
        ? h.span
            .class("text-xs text-muted-foreground")
            .attr("aria-label", "Rolls over")
            .children("→")
        : null,
    );
