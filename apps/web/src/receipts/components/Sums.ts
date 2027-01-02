import type { Book } from "@reeve/contract";
import type { Receipt } from "@reeve/contract/catalog";
import type { Html } from "effect/ui/html";
import { cn } from "@reeve/ui/cn";
import { Icon } from "@reeve/ui/icon";
import { CircleCheck } from "@reeve/ui/icons";
import { Money } from "#books/components/Money";
import { Adjustments } from "./Adjustments.ts";

interface SumRow {
  readonly label: string;
  readonly amount: number;
  readonly class?: string;
  readonly passed?: boolean;
}

const Sum = <M>(h: Html.H<M>, book: Book, { amount, class: className, label, passed }: SumRow) =>
  h.div
    .class(cn("flex min-h-7 items-center gap-2", className))
    .children(
      h.span.class("flex-1").children(label),
      passed === true
        ? h.span
            .attrs({ role: "img", "aria-label": "Adds up to the total" })
            .children(Icon(h, CircleCheck, "size-3.5 text-success"))
        : null,
      Money(h, book, { amount, tone: "none" }),
    );

export const hasSums = ({ adjustments, lines }: Receipt) =>
  lines.length > 0 || adjustments.length > 0;

const ROOM = { sums: 8, adjustment: 2, mismatch: 6, payments: 1.75 };

export const roomForSums = ({ adjustments, payments, status }: Receipt) => {
  const mismatch = status.balanced ? 0 : ROOM.mismatch;
  const linked = payments.length > 1 ? ROOM.payments : 0;
  return `${ROOM.sums + adjustments.length * ROOM.adjustment + mismatch + linked}rem`;
};

export const Sums = <M>(h: Html.H<M>, book: Book, receipt: Receipt) => {
  const { payments, status, total } = receipt;
  const { balanced, difference } = status;
  return h.section
    .class("px-3 pb-3 text-sm @max-4xl:pt-2")
    .attr("aria-label", "Sums")
    .children(
      Sum(h, book, { label: "Lines", amount: status.itemsTotal, class: "text-muted-foreground" }),
      Adjustments(h, { props: { receipt } }),
      Sum(h, book, {
        label: "Comes to",
        amount: status.expectedTotal,
        class: "mt-0.5 border-t pt-0.5 font-medium",
        passed: balanced,
      }),
      balanced
        ? null
        : h.div.class("contents").children(
            Sum(h, book, { label: "Total paid", amount: total, class: "text-muted-foreground" }),
            Sum(h, book, {
              label: difference > 0 ? "Missing" : "Too much",
              amount: Math.abs(difference),
              class: "text-warning-foreground",
            }),
          ),
      payments.length > 1
        ? Sum(h, book, {
            label: "Payments linked",
            amount: status.paidAmount,
            class: "text-muted-foreground",
          })
        : null,
    );
};
