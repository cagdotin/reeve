import { Receipt, ReceiptStatus } from "@reeve/contract/catalog";
import { Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { cn } from "@reeve/ui-next/cn";
import { Icon } from "@reeve/ui-next/icon";
import { CircleCheck } from "@reeve/ui-next/icons";
import { FailureSchema } from "#api/failure";
import { reported } from "#api/reported";
import { Money } from "#books/components/Money";
import { OpenBook } from "#books/components/OpenBook";
import { money } from "#books/format";
import { PageAlert } from "#shell/components/PageAlert";
import { notifyFailure } from "#toasts/services/Notify";
import { AddAdjustment } from "../services/AddAdjustment.ts";
import { Adjustments } from "./Adjustments.ts";

const ReckoningMessage = UiSchema.TaggedEnum({
  ClickedBalance: {},
  FailedBalance: FailureSchema.fields,
});

const ReckoningDefinition = Html.component({
  name: "Reckoning",
  props: Schema.Struct({ receipt: Receipt, status: ReceiptStatus }),
  model: Schema.Null,
  message: ReckoningMessage,
  reads: { book: OpenBook },
});

interface Sum {
  readonly label: string;
  readonly amount: number;
  readonly strong?: true;
  readonly ruled?: true;
}

const Row = ReckoningDefinition.fragment((h, { amount, label, ruled, strong }: Sum) =>
  h.div
    .key(label)
    .class(cn("flex items-baseline gap-3 py-0.5", ruled && "mt-0.5 border-t pt-1"))
    .children(
      h.dt
        .class("flex-1 text-xs", strong ? "text-foreground" : "text-muted-foreground")
        .children(label),
      h.dd
        .class("tabular-nums", strong && "font-medium")
        .children(Money(h, h.reads.book, { amount, tone: "none" })),
    ),
);

const paymentLine = ({ matched }: ReceiptStatus, total: number) => {
  if (matched) {
    return "Fully paid by its transactions.";
  }

  return total === 0 ? "Nothing to match." : "Not fully matched yet.";
};

export const Reckoning = ReckoningDefinition.make({
  init: () => null,
  update: {
    ClickedBalance: ($) =>
      $.run(
        AddAdjustment.make({
          params: { book: $.reads.book.id, receipt: $.props.receipt.id },
          payload: {
            kind: "rounding",
            amount: $.props.status.difference,
            description: "Difference",
          },
        }).pipe(Command.match(reported(ReckoningMessage.FailedBalance))),
      ),
    FailedBalance: ($, problem) => $.run(notifyFailure(problem)),
  },
  view: (h) => {
    const { receipt, status } = h.props;
    const { difference } = status;
    const { total } = receipt;

    const sums: readonly Sum[] = [
      { label: "Lines", amount: status.itemsTotal },
      { label: "Adjustments", amount: status.adjustmentsTotal },
      { label: "Comes to", amount: status.expectedTotal, ruled: true, strong: true },
      { label: "Total paid", amount: total, strong: true },
      { label: "Payments linked", amount: status.paidAmount, ruled: true },
    ];

    return h.div.class("grid gap-x-6 gap-y-3 @3xl:grid-cols-[minmax(0,1fr)_16rem]").children(
      Adjustments(h, { props: { receipt } }),
      h.div.class("grid content-start gap-2 text-[13px]").children(
        h.dl(sums.map((sum) => Row(h, sum))),
        status.balanced
          ? h.p
              .class("flex items-start gap-1.5 text-xs text-success-foreground")
              .children(
                Icon(h, CircleCheck, "mt-px size-3.5 shrink-0"),
                "The lines and adjustments add up to the total.",
              )
          : PageAlert(h, {
              key: "receipt-balance",
              variant: "warning",
              title: `${money(h.reads.book, Math.abs(difference))} ${difference > 0 ? "missing from" : "more than"} the total.`,
              action: Button(h, { variant: "ghost", loading: h.isRunning(AddAdjustment) })
                .on("click", ReckoningMessage.ClickedBalance())
                .children("Balance with an adjustment"),
            }),
        h.p.class("text-xs text-muted-foreground").children(paymentLine(status, total)),
      ),
      receipt.warnings.flatMap(({ code, lineId, message }) =>
        code === "line_total_mismatch"
          ? [
              PageAlert(h, {
                key: `mismatch-${lineId ?? message}`,
                variant: "warning",
                title: message,
              }),
            ]
          : [],
      ),
    );
  },
});
