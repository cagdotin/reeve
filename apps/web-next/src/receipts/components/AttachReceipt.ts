import { MATCH_WINDOW } from "@reeve/contract/receipts";
import { addDays } from "@reeve/contract/rules";
import { Layer, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { Dialog } from "@reeve/ui-next/dialog";
import { Icon } from "@reeve/ui-next/icon";
import { Link, Plus } from "@reeve/ui-next/icons";
import { Spinner } from "@reeve/ui-next/spinner";
import { inBook } from "#api/book-data";
import { describeFailure, FailureSchema } from "#api/failure";
import { Money } from "#books/components/Money";
import { OpenBook } from "#books/components/OpenBook";
import { day, money } from "#books/format";
import { notifyFailure } from "#toasts/services/Notify";
import { ListReceipts } from "../queries/ListReceipts.ts";
import { CreateReceipt } from "../services/CreateReceipt.ts";
import { LinkPayment } from "../services/LinkPayment.ts";
import { ReceiptSourceSchema } from "../source.ts";
import { NewReceiptDialog } from "./NewReceipt.ts";
import { StatusBadges } from "./status-badges.ts";

const CANDIDATES = 50;

const AttachReceiptMessage = UiSchema.TaggedEnum({
  ClickedLink: { receipt: Schema.String },
  ClickedNew: {},
  Closed: {},
  FailedLink: FailureSchema.fields,
});

export const AttachReceiptEvents = UiSchema.TaggedEnum({ Closed: {} });

export const AttachReceiptDialog = Html.component({
  name: "AttachReceiptDialog",
  props: Schema.Struct({ source: ReceiptSourceSchema }),
  model: Schema.Struct({
    creating: Schema.Boolean,
    linking: Schema.NullOr(Schema.String),
  }),
  message: AttachReceiptMessage,
  events: AttachReceiptEvents,
  reads: { book: OpenBook },
  queries: {
    receipts: {
      query: ListReceipts,
      args: ({ props, reads }) =>
        inBook(reads.book, {
          unmatched: true,
          from: addDays(props.source.date, -MATCH_WINDOW.after),
          to: addDays(props.source.date, MATCH_WINDOW.before),
          limit: CANDIDATES,
        }),
    },
  },
}).make({
  init: () => ({ creating: false, linking: null }),
  update: {
    ClickedLink: ($, { receipt }) =>
      $.evolve({ linking: receipt }).run(
        LinkPayment.make({
          params: { book: $.reads.book.id, receipt },
          payload: { transaction: $.props.source.transactionId },
        }).pipe(
          Command.match({
            onSuccess: () => AttachReceiptMessage.Closed(),
            onFailure: (problem) => AttachReceiptMessage.FailedLink(describeFailure(problem)),
          }),
        ),
      ),
    ClickedNew: ($) => $.evolve({ creating: true }),
    Closed: ($) => $.emit(AttachReceiptEvents.Closed()),
    FailedLink: ($, problem) => $.evolve({ linking: null }).run(notifyFailure(problem)),
  },
  view: (h, model) => {
    const { source } = h.props;
    const { book } = h.reads;
    const paid = -source.amount;
    const { receipts } = h.queries;

    if (model.creating) {
      return NewReceiptDialog(h, {
        props: { source },
        onEmit: { Closed: () => AttachReceiptMessage.Closed() },
      });
    }

    const off = ({ status, total }: (typeof near)[number]) =>
      Math.abs(total - status.paidAmount - paid);

    const near = AsyncResult.getOrElse(receipts, () => ({ receipts: [], total: 0 })).receipts;

    return Dialog(h, {
      key: "attach-receipt",
      open: true,
      class: "max-w-lg",
      panelClass: "grid gap-1.5",
      title: "Attach a receipt",
      description: `${source.payee ?? "No payee"} · ${day(book, source.date)} · ${money(book, paid)}`,
      onClose: AttachReceiptMessage.Closed(),
      children: [
        AsyncResult.isInitial(receipts) ? Spinner(h, "mx-auto") : null,
        AsyncResult.isSuccess(receipts) && near.length === 0
          ? h.p
              .class("py-4 text-center text-sm text-muted-foreground")
              .children("No unpaid receipt dated near this transaction.")
          : null,
        ...near
          .toSorted((a, b) => off(a) - off(b))
          .map((receipt) =>
            h.div
              .key(receipt.id)
              .class("flex items-center gap-3 rounded-lg border px-3 py-2 text-[13px]")
              .children(
                h.div
                  .class("grid min-w-0 flex-1 gap-1")
                  .children(
                    h.span
                      .class("truncate")
                      .children(
                        `${receipt.payee ?? "No store"} `,
                        h.span
                          .class("text-muted-foreground")
                          .children(`· ${day(book, receipt.date)}`),
                      ),
                    StatusBadges(h, receipt.status),
                  ),
                Money(h, book, { amount: receipt.total, tone: "none" }),
                Button(h, {
                  variant: receipt.total === paid ? "default" : "outline",
                  loading: h.isRunning(LinkPayment) && model.linking === receipt.id,
                })
                  .on("click", AttachReceiptMessage.ClickedLink({ receipt: receipt.id }))
                  .children(Icon(h, Link), "Link"),
              ),
          ),
      ],
      footer: [
        Button(h, { variant: "outline" })
          .on("click", AttachReceiptMessage.ClickedNew())
          .children(Icon(h, Plus), "New receipt from this transaction"),
      ],
    });
  },
});

export const AttachReceipt = AttachReceiptDialog.pipe(
  Component.provide(Layer.mergeAll(CreateReceipt.layer, LinkPayment.layer, ListReceipts.layer)),
);
