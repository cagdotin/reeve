import type { Account, Book } from "@reeve/contract";
import type { Html } from "effect/ui/html";
import { Icon } from "@reeve/ui-next/icon";
import { CircleCheck, Lock } from "@reeve/ui-next/icons";
import { day } from "#books/format";
import { Money } from "#books/components/Money";

export interface BalancesOptions {
  readonly book: Book;
  readonly accounts: readonly Account[];
  readonly reconciledThrough: string | null;
  readonly closed: boolean;
  readonly allClear: string | null;
}

export const Balances = <M>(h: Html.H<M>, options: BalancesOptions) => {
  const { accounts, allClear, book, closed, reconciledThrough } = options;

  const figure = (label: string, key: "balance" | "cleared" | "uncleared", look: string) =>
    h.div.class("flex items-baseline gap-1.5").children(
      h.dt.class("text-xs text-muted-foreground").children(label),
      h.dd(
        Money(h, book, {
          amount: accounts.reduce((sum, account) => sum + account[key], 0),
          class: look,
        }),
      ),
    );

  return h.dl
    .class("flex min-h-11 flex-wrap items-center gap-x-5 gap-y-1 border-b px-3 py-1.5 tabular-nums")
    .attr("aria-label", "Balances")
    .children(
      figure("Balance", "balance", "text-base font-medium"),
      figure("Cleared", "cleared", "text-[13px]"),
      figure("Uncleared", "uncleared", "text-[13px]"),
      reconciledThrough === null
        ? null
        : h.div
            .class("text-xs text-muted-foreground")
            .children(`Reconciled through ${day(book, reconciledThrough)}`),
      closed
        ? h.div
            .class("flex items-center gap-1 text-xs text-muted-foreground")
            .children(Icon(h, Lock, "size-3.5"), " Closed")
        : null,
      allClear === null
        ? null
        : h.div
            .class("flex items-center gap-1 text-xs text-muted-foreground")
            .attr("title", allClear)
            .children(Icon(h, CircleCheck, "size-3.5 text-success"), "All clear"),
    );
};
