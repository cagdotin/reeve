import type { RegisterRow } from "@reeve/contract";
import type { Output } from "@reeve/contract/operations";
import type { Html } from "effect/ui/html";
import { cn } from "@reeve/ui-next/cn";
import { Icon } from "@reeve/ui-next/icon";
import { Paperclip, Receipt } from "@reeve/ui-next/icons";
import { RowMenu } from "#components/table";
import { AppRoute } from "#routes";

export type RowReceipts = Output<"transactions_with_receipts">[number];

const receiptHref = (receipt: string) => AppRoute.Receipt.href({ params: { receipt } });

export const ReceiptMark = <M>(h: Html.H<M>, receipts: RowReceipts | undefined) => {
  const first = receipts?.receiptIds[0];

  if (receipts === undefined || first === undefined) {
    return h.span.class("w-5 shrink-0");
  }

  const label = receipts.applied ? "Receipt, applied" : "Receipt, not applied yet";

  return h.a
    .class(
      "flex size-5 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-accent hover:text-foreground",
    )
    .attrs({ href: receiptHref(first), "aria-label": label, title: label })
    .children(
      Icon(
        h,
        Receipt,
        cn("size-3.5", receipts.applied && "fill-success/25 text-success-foreground"),
      ),
    );
};

export const ReceiptMenu = <M>(
  h: Html.H<M>,
  row: RegisterRow,
  receipts: RowReceipts | undefined,
  onAttach: M,
) => {
  const ids = receipts?.receiptIds ?? [];

  return RowMenu(h, {
    key: `receipts-${row.postingId}`,
    label: "Transaction actions",
    groups: [
      {
        id: "receipts",
        items: [
          { value: "attach", label: "Attach receipt…", icon: Paperclip },
          ...ids.map((id, index) => ({
            value: id,
            label: `Open receipt${ids.length > 1 ? ` ${index + 1}` : ""}`,
            icon: Receipt,
            href: receiptHref(id),
          })),
        ],
      },
    ],
    onPick: (value) => (value === "attach" ? onAttach : undefined),
  });
};
