import { CategoryGroup } from "@reeve/contract";
import { Receipt } from "@reeve/contract/catalog";
import type { ReceiptAdjustment, ReceiptLine } from "@reeve/contract/catalog";
import { lineMismatch } from "@reeve/contract/receipts";
import { Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button, Pressable } from "@reeve/ui/button";
import { Icon } from "@reeve/ui/icon";
import { Plus, TriangleAlert } from "@reeve/ui/icons";
import { writeAt } from "#api/book-data";
import { UpdateReceipt } from "#api/operations";
import { Money } from "#books/components/Money";
import { OpenBook } from "#books/components/OpenBook";
import { money } from "#books/format";
import { CategorySelect } from "#categories/components/CategorySelect";
import { TableHeader, TableRow } from "#components/table";
import { Pane } from "#pane/components/Pane";
import { ADJUSTMENT_LABELS, lineName, quantityText } from "../measures.ts";
import { receiptPane, ReceiptRequestSchema } from "../request.ts";
import { NewLineForm } from "./NewLineForm.ts";

const LINE = "min-w-0 flex-1";

const QUANTITY =
  "w-32 shrink-0 truncate text-right text-xs text-muted-foreground tabular-nums @max-2xl:hidden";

const CATEGORY = "w-48 shrink-0 @max-2xl:w-32";

const TOTAL = "flex w-20 shrink-0 items-center justify-end gap-1 tabular-nums @max-2xl:w-16";

const LinesMessage = UiSchema.TaggedEnum({
  ClickedLine: { line: Schema.String },
  PickedCategory: { line: Schema.String, category: Schema.NullOr(Schema.String) },
  ClickedAdd: {},
});

const LinesDefinition = Html.component({
  name: "Lines",
  props: Schema.Struct({ receipt: Receipt, groups: Schema.Array(CategoryGroup) }),
  model: Schema.Struct({ adding: Schema.Boolean }),
  message: LinesMessage,
  reads: { book: OpenBook, pane: Pane },
});

const Differs = LinesDefinition.fragment((h, line: ReceiptLine) => {
  const mismatch = lineMismatch(line);
  if (mismatch === null) {
    return null;
  }
  const words = `Differs from quantity × price by ${money(h.reads.book, mismatch)}`;
  return h.span
    .attrs({ role: "img", title: words, "aria-label": words })
    .children(Icon(h, TriangleAlert, "size-3.5 text-warning"));
});

const Line = LinesDefinition.fragment((h, line: ReceiptLine) => {
  const { book } = h.reads;
  const open = LinesMessage.ClickedLine({ line: line.id });
  const name = lineName(line);
  const printed = line.product === null || line.product === line.text ? "" : line.text;
  const quantity = quantityText(line, (amount) => money(book, amount));
  return TableRow(h, {
    key: line.id,
    record: `line ${line.id}`,
    class: "@max-2xl:h-12",
    onOpen: open,
    children: [
      h.span
        .class(LINE, "flex items-baseline gap-2 @max-2xl:grid @max-2xl:gap-0")
        .children(
          Pressable(h, "name", "max-w-full truncate @max-2xl:justify-self-start")
            .attr("title", name)
            .on("click", open)
            .children(name),
          h.span
            .class("min-w-0 truncate text-xs text-muted-foreground")
            .children(
              printed,
              quantity === ""
                ? null
                : h.span
                    .class("@2xl:hidden")
                    .children(printed === "" ? quantity : ` · ${quantity}`),
            ),
        ),
      h.span.class(QUANTITY).children(quantity),
      h.div.class(CATEGORY).children(
        CategorySelect(h, {
          key: `category-${line.id}`,
          label: `Category of ${name}`,
          placeholder: "Category…",
          groups: h.props.groups,
          value: line.budgetCategoryId,
          inherited: { name: line.effectiveBudgetCategory, from: "From the item category" },
          onPick: (category) => LinesMessage.PickedCategory({ line: line.id, category }),
        }),
      ),
      h.span
        .class(TOTAL)
        .children(Differs(h, line), Money(h, book, { amount: line.lineTotal, tone: "none" })),
    ],
  });
});

const Adjustment = LinesDefinition.fragment(
  (h, { amount, description, id, kind }: ReceiptAdjustment) =>
    h.div
      .key(id)
      .class("flex h-8 items-center gap-2 border-b px-3 text-sm text-muted-foreground")
      .children(
        h.span
          .class(LINE, "truncate")
          .children(
            ADJUSTMENT_LABELS[kind],
            description === null ? null : h.span.class("ms-2 text-xs").children(description),
          ),
        h.span.class(TOTAL).children(Money(h, h.reads.book, { amount, tone: "none" })),
      ),
);

export const Lines = LinesDefinition.make({
  init: ({ props }) => ({ adding: props.receipt.lines.length === 0 }),
  update: {
    ClickedLine: ($, { line: id }) => {
      const line = $.props.receipt.lines.find((each) => each.id === id);
      return line === undefined
        ? $.model
        : $.send(Pane, receiptPane.open(ReceiptRequestSchema.EditingLine({ line })));
    },
    PickedCategory: ($, { category, line }) =>
      $.run(
        UpdateReceipt.make(
          writeAt($.reads.book, $.props.receipt.id, {
            lines: [{ id: line, budgetCategoryId: category }],
          }),
        ).pipe(Command.asNoop),
      ),
    ClickedAdd: ($) => $.evolve({ adding: true }),
  },
  view: (h, { adding }) => {
    const { adjustments, id, lines, total } = h.props.receipt;
    const empty = lines.length === 0;
    return h.section
      .class("@container")
      .attr("aria-label", "Lines")
      .children(
        empty
          ? null
          : TableHeader(h).children(
              h.span.class(LINE).children("Line"),
              h.span.class(QUANTITY).children("Quantity"),
              h.span.class(CATEGORY, "px-1.5").children("Category"),
              h.span.class(TOTAL).children("Total"),
            ),
        lines.map((line) => Line(h, line)),
        empty
          ? h.p
              .class("px-3 pt-6 pb-4 text-center text-sm text-muted-foreground")
              .children("No lines yet. Type them as the receipt prints them.")
          : null,
        adding || empty ? NewLineForm(h, { props: { receipt: id } }) : null,
        adjustments.map((each) => Adjustment(h, each)),
        empty
          ? null
          : h.div
              .class("flex h-9 items-center gap-2 border-b px-3 text-sm font-medium")
              .children(
                adding
                  ? null
                  : Button(h, { variant: "ghost", class: "-ms-2" })
                      .on("click", LinesMessage.ClickedAdd())
                      .children(Icon(h, Plus), "Add line"),
                h.span.class(LINE, "text-right").children("Total"),
                h.span
                  .class(TOTAL)
                  .children(Money(h, h.reads.book, { amount: total, tone: "none" })),
              ),
      );
  },
});
