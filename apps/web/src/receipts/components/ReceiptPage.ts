import type { Receipt } from "@reeve/contract/catalog";
import { Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui/button";
import { Icon } from "@reeve/ui/icon";
import { Ellipsis, Pencil, Trash2 } from "@reeve/ui/icons";
import { Menu } from "@reeve/ui/menu";
import { ofBook } from "#api/book-data";
import { GetReceipt, ListCategories, ListItemCategories } from "#api/operations";
import { Money } from "#books/components/Money";
import { OpenBook } from "#books/components/OpenBook";
import { day } from "#books/format";
import { plural } from "#components/plural";
import { goToRoute } from "#navigation";
import { Pane } from "#pane/components/Pane";
import { AppRoute } from "#routes";
import { isLoaded, Page, QueryBody } from "#shell/components/Page";
import { receiptTarget } from "../deletion.ts";
import { receiptPane, ReceiptRequestSchema } from "../request.ts";
import { AttachPhotos } from "../services/AttachPhotos.ts";
import { Checks } from "./Checks.ts";
import { DeleteReceiptDialog } from "./DeleteReceipt.ts";
import { LineEditor } from "./LineEditor.ts";
import { Lines } from "./Lines.ts";
import { Payments } from "./Payments.ts";
import { Photos } from "./Photos.ts";
import { ReceiptAlerts } from "./ReceiptAlerts.ts";
import { ReceiptEditor } from "./ReceiptEditor.ts";
import { hasSums, roomForSums, Sums } from "./Sums.ts";

const ReceiptPageMessage = UiSchema.TaggedEnum({
  ClickedEdit: {},
  ClickedDelete: {},
  ClosedDelete: {},
  DeletedReceipt: {},
});

const ReceiptPageDefinition = Html.component({
  name: "ReceiptPage",
  props: Schema.Struct({ route: AppRoute.subset(["Receipt"]) }),
  model: Schema.Struct({ deleting: Schema.Boolean }),
  message: ReceiptPageMessage,
  reads: { book: OpenBook, pane: Pane },
  queries: {
    receipt: {
      query: GetReceipt,
      args: ({ props, reads }) => ({
        params: { book: reads.book.id, id: props.route.params.receipt },
      }),
    },
    groups: { query: ListCategories, args: ofBook },
    itemCategories: { query: ListItemCategories, args: ofBook },
  },
});

const Facts = ReceiptPageDefinition.fragment((h, receipt: Receipt) => {
  const { book } = h.reads;
  const { lines, payee, printedStore, time } = receipt;
  const facts = [
    time === null ? day(book, receipt.date) : `${day(book, receipt.date)}, ${time}`,
    ...(lines.length === 0 ? [] : [plural(lines.length, "line")]),
    ...(payee === null || printedStore === null || printedStore === payee
      ? []
      : [`Printed as ${printedStore}`]),
  ];
  return h.section
    .class("flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b px-3 py-3")
    .attr("aria-label", "Summary")
    .children(
      Money(h, book, {
        amount: receipt.total,
        tone: "none",
        class: "text-xl leading-7 font-medium",
      }),
      h.span.class("text-sm text-muted-foreground").children(facts.join(" · ")),
    );
});

const Actions = ReceiptPageDefinition.fragment((h) => {
  const disabled = !isLoaded(h.queries.receipt);
  return h.div.class("contents").children(
    Button(h, { variant: "ghost", disabled })
      .attrs({ "aria-label": "Edit receipt", title: "Edit receipt" })
      .on("click", ReceiptPageMessage.ClickedEdit())
      .children(Icon(h, Pencil), h.span.class("max-md:hidden").children("Edit")),
    Menu(h, {
      key: "receipt-actions",
      align: "end",
      disabled,
      groups: [
        {
          id: "delete",
          items: [{ value: "delete", label: "Delete receipt…", icon: Trash2, danger: true }],
        },
      ],
      onPick: () => ReceiptPageMessage.ClickedDelete(),
      trigger: (trigger) =>
        trigger({
          element: Button(h, { size: "icon", variant: "ghost" })
            .attr("aria-label", "Receipt actions")
            .children(Icon(h, Ellipsis)),
        }),
    }),
  );
});

const PaneContent = ReceiptPageDefinition.fragment((h, receipt: Receipt) => {
  const { book, pane } = h.reads;
  const request = receiptPane.shown(pane);
  const groups = AsyncResult.getOrElse(h.queries.groups, () => []);
  const itemCategories = AsyncResult.getOrElse(h.queries.itemCategories, () => []);
  return request === null
    ? null
    : ReceiptRequestSchema.match(request, {
        Creating: () => null,
        Editing: () =>
          ReceiptEditor(h, { key: `receipt:${pane.opened}`, props: { book, receipt } }),
        EditingLine: ({ line }) =>
          LineEditor(h, {
            key: `line:${pane.opened}`,
            props: {
              book,
              line: receipt.lines.find(({ id }) => id === line.id) ?? line,
              payeeId: receipt.payeeId,
              order: receipt.lines.map(({ id }) => id),
              groups,
              itemCategories,
            },
          }),
      });
});

const Notes = ReceiptPageDefinition.fragment((h, notes: string) =>
  h.section
    .class("border-b px-3 py-2 text-sm whitespace-pre-wrap text-muted-foreground")
    .attr("aria-label", "Notes")
    .children(notes),
);

const Document = ReceiptPageDefinition.fragment((h, receipt: Receipt) => {
  const { book } = h.reads;
  const { notes } = receipt;
  const groups = AsyncResult.getOrElse(h.queries.groups, () => []);
  return h.div
    .class("flex flex-1 flex-col @4xl:grid @4xl:grid-cols-[minmax(0,1fr)_minmax(18rem,26rem)]")
    .children(
      ReceiptAlerts(h, { props: { receipt, groups } }),
      h.div
        .class("contents @4xl:block @4xl:min-w-0")
        .children(
          h.div
            .class("order-1")
            .children(
              Facts(h, receipt),
              notes === null ? null : Notes(h, notes),
              Checks(h, receipt),
              Payments(h, { props: { receipt } }),
            ),
          h.div.class("order-3 min-w-0").children(Lines(h, { props: { receipt, groups } })),
        ),
      h.div.class("order-2 min-w-0 border-b @4xl:border-s @4xl:border-b-0").children(
        h.div
          .class("@4xl:sticky @4xl:top-(--sticky-top)")
          .style({ "--under-photo": roomForSums(receipt) })
          .children(
            Photos(h, { props: { receipt } }),
            hasSums(receipt) ? Sums(h, book, receipt) : null,
          ),
      ),
    );
});

export const ReceiptPageNoDeps = ReceiptPageDefinition.make({
  init: () => ({ deleting: false }),
  update: {
    ClickedEdit: ($) =>
      Option.match(AsyncResult.value($.queries.receipt), {
        onNone: () => $.model,
        onSome: (receipt) =>
          $.send(Pane, receiptPane.open(ReceiptRequestSchema.Editing({ receipt }))),
      }),
    ClickedDelete: ($) => $.evolve({ deleting: true }),
    ClosedDelete: ($) => $.evolve({ deleting: false }),
    DeletedReceipt: ($) => $.run(goToRoute(AppRoute.Receipts())),
  },
  view: (h, { deleting }) => {
    const { receipt: result } = h.queries;
    const loaded = AsyncResult.value(result);
    return Page(h, {
      title: Option.match(loaded, {
        onNone: () => "",
        onSome: ({ payee }) => payee ?? "No store",
      }),
      width: "window",
      actions: Actions(h),
      children: [
        QueryBody(h, result, (receipt) => Document(h, receipt)),
        Option.match(loaded, {
          onNone: () => null,
          onSome: (receipt) => PaneContent(h, receipt),
        }),
        deleting && Option.isSome(loaded)
          ? DeleteReceiptDialog(h, {
              props: { target: receiptTarget(loaded.value) },
              onEmit: {
                Closed: () => ReceiptPageMessage.ClosedDelete(),
                Deleted: () => ReceiptPageMessage.DeletedReceipt(),
              },
            })
          : null,
      ],
    });
  },
});

export const ReceiptPage = ReceiptPageNoDeps.pipe(Component.provide(AttachPhotos.layer));
