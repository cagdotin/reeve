import { CategoryGroup } from "@reeve/contract";
import { ItemCategory, Receipt } from "@reeve/contract/catalog";
import { Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { surfaceClass } from "@reeve/ui/surface";
import { writeAt } from "#api/book-data";
import { UpdateReceipt } from "#api/operations";
import { OpenBook } from "#books/components/OpenBook";
import { beforeWhenMoved } from "../live-line.ts";
import { LineRow } from "./LineRow.ts";
import { NewLineForm } from "./NewLineForm.ts";

const LinesMessage = UiSchema.TaggedEnum({
  Retotaled: { line: Schema.String, total: Schema.NullOr(Schema.Finite) },
  Moved: { line: Schema.String, by: Schema.Literals([-1, 1]) },
  Deleted: { line: Schema.String },
});

export const LinesEvents = UiSchema.TaggedEnum({
  Retotaled: { line: Schema.String, total: Schema.NullOr(Schema.Finite) },
});

export const Lines = Html.component({
  name: "Lines",
  props: Schema.Struct({
    receipt: Receipt,
    groups: Schema.Array(CategoryGroup),
    itemCategories: Schema.Array(ItemCategory),
  }),
  model: Schema.Null,
  message: LinesMessage,
  events: LinesEvents,
  reads: { book: OpenBook },
}).make({
  init: () => null,
  update: ($, message) => {
    const { receipt } = $.props;
    const change = (payload: Parameters<typeof UpdateReceipt.make>[0]["payload"]) =>
      $.run(UpdateReceipt.make(writeAt($.reads.book, receipt.id, payload)).pipe(Command.asNoop));
    return LinesMessage.match(message, {
      Retotaled: ({ line, total }) => $.emit(LinesEvents.Retotaled({ line, total })),
      Moved: ({ by, line }) => {
        const before = beforeWhenMoved(
          receipt.lines.map(({ id }) => id),
          line,
          by,
        );
        return before === undefined ? $.model : change({ lines: [{ id: line, before }] });
      },
      Deleted: ({ line }) => change({ removeLines: [line] }),
    });
  },
  view: (h) => {
    const { groups, itemCategories, receipt } = h.props;
    const { lines, payeeId } = receipt;
    return h.section
      .class(surfaceClass("card", "overflow-hidden"))
      .attr("aria-label", "Lines")
      .children(
        h.div
          .class(
            "flex h-8 items-center gap-1 border-b bg-muted/40 px-1.5 text-xs text-muted-foreground max-md:hidden",
          )
          .children(
            h.span.class("w-6 shrink-0"),
            h.span.class("min-w-0 flex-1 px-1.5").children("Line"),
            h.span.class("w-24 shrink-0 px-1.5").children("Code"),
            h.span.class("w-16 shrink-0 px-1.5 text-right").children("Qty"),
            h.span.class("w-18 shrink-0 px-1.5").children("Unit"),
            h.span.class("w-22 shrink-0 px-1.5 text-right").children("Price"),
            h.span.class("w-24 shrink-0 px-1.5 text-right").children("Total"),
          ),
        lines.map((line, index) =>
          LineRow(h, {
            key: line.id,
            props: {
              line,
              payeeId,
              groups,
              itemCategories,
              first: index === 0,
              last: index === lines.length - 1,
            },
            onEmit: {
              Retotaled: ({ total }) => LinesMessage.Retotaled({ line: line.id, total }),
              Moved: ({ by }) => LinesMessage.Moved({ line: line.id, by }),
              Deleted: () => LinesMessage.Deleted({ line: line.id }),
            },
          }),
        ),
        lines.length === 0
          ? h.p
              .class("px-3 py-6 text-center text-sm text-muted-foreground")
              .children("No lines yet. Type them as the receipt prints them.")
          : null,
        NewLineForm(h, { props: { receipt: receipt.id } }),
      );
  },
});
