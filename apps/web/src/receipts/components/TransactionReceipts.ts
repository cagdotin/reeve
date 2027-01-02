import type { Receipt } from "@reeve/contract/catalog";
import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button, ButtonLink } from "@reeve/ui/button";
import { Icon } from "@reeve/ui/icon";
import { ArrowUpRight, Paperclip } from "@reeve/ui/icons";
import { surfaceClass } from "@reeve/ui/surface";
import { inBook } from "#api/book-data";
import { GetReceipt, ListReceipts } from "#api/operations";
import { Money } from "#books/components/Money";
import { OpenBook } from "#books/components/OpenBook";
import { plural } from "#components/plural";
import { lazyPart } from "#load-part";
import { Pane } from "#pane/components/Pane";
import { PaneSection } from "#pane/form";
import { AppRoute } from "#routes";
import { isShownImage, lineName, photoUrl } from "../measures.ts";
import { ReceiptSourceSchema } from "../source.ts";

const AttachReceipt = lazyPart("AttachReceipt", () => import("./AttachReceipt.ts"));

const LINES_SHOWN = 6;

const statusWords = ({ autoApplied, status }: Receipt) => {
  if (status.lineCount > 0 && !status.balanced) {
    return "Doesn't add up";
  }
  if (status.applied) {
    return autoApplied ? "Applied by itself" : "Applied";
  }
  return status.uncategorizedLines > 0
    ? `${status.uncategorizedLines} without a category`
    : "Not applied";
};

const AttachedReceipt = Html.component({
  name: "AttachedReceipt",
  props: Schema.Struct({ receipt: Schema.String }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { book: OpenBook },
  queries: {
    receipt: {
      query: GetReceipt,
      args: ({ props, reads }) => ({ params: { book: reads.book.id, id: props.receipt } }),
    },
  },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const { book } = h.reads;
    const receipt = AsyncResult.getOrElse(h.queries.receipt, () => null);
    const href = AppRoute.Receipt.href({ params: { receipt: h.props.receipt } });
    if (receipt === null) {
      return h.div.class("h-8");
    }
    const { lines, photos } = receipt;
    const photo = photos.find(({ exists, mimeType }) => exists && isShownImage(mimeType));
    const more = lines.length - LINES_SHOWN;
    return h.div.class("flex min-w-0 items-start gap-3 text-sm").children(
      photo === undefined
        ? null
        : h.a
            .class(
              surfaceClass(
                "inset",
                "block w-16 shrink-0 overflow-hidden outline-none focus-visible:ring-2 focus-visible:ring-ring",
              ),
            )
            .attrs({ href, "aria-label": "Open the receipt's photo" })
            .children(
              h.img
                .class("max-h-28 w-full object-cover object-top")
                .attrs({ src: photoUrl(book.id, photo.id), alt: "" }),
            ),
      h.div.class("grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)] gap-1.5").children(
        h.div
          .class("flex items-center gap-2")
          .children(
            h.span
              .class("min-w-0 flex-1 truncate text-muted-foreground")
              .children(
                `${lines.length === 0 ? "No lines yet" : plural(lines.length, "line")} · ${statusWords(receipt)}`,
              ),
            ButtonLink(h, href, { variant: "ghost" }).children("Open", Icon(h, ArrowUpRight)),
          ),
        h.ul.class("grid grid-cols-[minmax(0,1fr)] gap-1").children(
          lines.slice(0, LINES_SHOWN).map((line) =>
            h.li
              .key(line.id)
              .class("flex gap-3")
              .children(
                h.span.class("min-w-0 flex-1 truncate").children(lineName(line)),
                Money(h, book, { amount: line.lineTotal, tone: "none" }),
              ),
          ),
        ),
        more > 0
          ? h.span.class("text-xs text-muted-foreground").children(`and ${more} more`)
          : null,
      ),
    );
  },
});

const TransactionReceiptsMessage = UiSchema.TaggedEnum({
  ClickedAttach: {},
  ClosedAttach: {},
  RequestedNew: {},
});

export const TransactionReceiptsEvents = UiSchema.TaggedEnum({ RequestedNew: {} });

export const TransactionReceipts = Html.component({
  name: "TransactionReceipts",
  props: Schema.Struct({ source: ReceiptSourceSchema, canAttach: Schema.Boolean }),
  model: Schema.Struct({ attaching: Schema.Boolean }),
  message: TransactionReceiptsMessage,
  events: TransactionReceiptsEvents,
  reads: { book: OpenBook, pane: Pane },
  queries: {
    receipts: {
      query: ListReceipts,
      args: ({ props, reads }) => inBook(reads.book, { transaction: props.source.transactionId }),
    },
  },
}).make({
  init: () => ({ attaching: false }),
  update: {
    ClickedAttach: ($) => $.evolve({ attaching: true }),
    ClosedAttach: ($) => $.evolve({ attaching: false }),
    RequestedNew: ($) =>
      $.evolve({ attaching: false }).emit(TransactionReceiptsEvents.RequestedNew()),
  },
  view: (h, { attaching }) => {
    const { canAttach, source } = h.props;
    const { receipts } = h.queries;
    const found = AsyncResult.getOrElse(receipts, () => null)?.receipts ?? [];
    if (!AsyncResult.isSuccess(receipts) || (found.length === 0 && !canAttach)) {
      return h.div.attr("hidden", "");
    }
    return PaneSection(h, {
      title: found.length > 1 ? "Receipts" : "Receipt",
      ...(canAttach && {
        action: Button(h, { variant: "ghost" })
          .on("click", TransactionReceiptsMessage.ClickedAttach())
          .children(Icon(h, Paperclip), found.length === 0 ? "Attach…" : "Attach another…"),
      }),
      children: [
        ...found.map(({ id }) => AttachedReceipt(h, { key: id, props: { receipt: id } })),
        found.length === 0
          ? h.p
              .class("text-sm text-muted-foreground")
              .children("No receipt shows what this paid for.")
          : null,
        attaching
          ? AttachReceipt(h, {
              key: "attach",
              props: { source },
              onEmit: {
                Closed: () => TransactionReceiptsMessage.ClosedAttach(),
                RequestedNew: () => TransactionReceiptsMessage.RequestedNew(),
              },
              fallback: () => h.div.attr("hidden", ""),
            })
          : null,
      ],
    });
  },
});
