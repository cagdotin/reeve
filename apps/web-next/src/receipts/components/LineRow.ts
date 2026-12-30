import { CategoryGroup } from "@reeve/contract";
import { ItemCategory, ReceiptLine } from "@reeve/contract/catalog";
import type { ReceiptUnit } from "@reeve/contract/catalog";
import { Schema } from "effect";
import { constUndefined } from "effect/Function";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { cn } from "@reeve/ui-next/cn";
import { Icon } from "@reeve/ui-next/icon";
import { ArrowDown, ArrowUp, EllipsisVertical, Trash2, TriangleAlert } from "@reeve/ui-next/icons";
import { Menu } from "@reeve/ui-next/menu";
import { describeFailure, FailureSchema } from "#api/failure";
import { OpenBook } from "#books/components/OpenBook";
import { money, moneyOf, parseMoney } from "#books/format";
import { CellInput } from "#components/CellInput";
import { ProductPicker } from "#products/components/ProductPicker";
import { notifyFailure } from "#toasts/services/Notify";
import { LiveLineSchema, mismatchOf, typedLine } from "../live-line.ts";
import type { LiveLine } from "../live-line.ts";
import { formatPrice, parsePrice, parseQuantity, textOrNull } from "../measures.ts";
import { UpdateLine } from "../services/UpdateLine.ts";
import { BudgetCategorySelect, ItemCategorySelect, UnitSelect } from "./line-selects.ts";

const FigureSchema = Schema.Literals(["quantity", "unitPrice", "lineTotal"]);

type Figure = typeof FigureSchema.Type;

interface LineChange extends LiveLine {
  readonly text?: string;
  readonly code?: string | null;
  readonly unit?: ReceiptUnit | null;
  readonly itemCategoryId?: string | null;
  readonly budgetCategoryId?: string | null;
}

const LineRowMessage = UiSchema.TaggedEnum({
  DraftedFigure: { figure: FigureSchema, text: Schema.NullOr(Schema.String) },
  CommittedFigure: { figure: FigureSchema, text: Schema.String },
  CommittedText: { text: Schema.String },
  CommittedCode: { text: Schema.String },
  PickedUnit: { unit: ReceiptLine.fields.unit },
  PickedItemCategory: { category: Schema.NullOr(Schema.String) },
  PickedBudgetCategory: { category: Schema.NullOr(Schema.String) },
  PickedAction: { action: Schema.String },
  SettledSave: {},
  FailedSave: FailureSchema.fields,
});

export const LineRowEvents = UiSchema.TaggedEnum({
  Retotaled: { total: Schema.NullOr(Schema.Finite) },
  Moved: { by: Schema.Literals([-1, 1]) },
  Deleted: {},
});

const LineRowDefinition = Html.component({
  name: "LineRow",
  props: Schema.Struct({
    line: ReceiptLine,
    payeeId: Schema.NullOr(Schema.String),
    groups: Schema.Array(CategoryGroup),
    itemCategories: Schema.Array(ItemCategory),
    first: Schema.Boolean,
    last: Schema.Boolean,
  }),
  model: Schema.Struct({ live: LiveLineSchema }),
  message: LineRowMessage,
  events: LineRowEvents,
  reads: { book: OpenBook },
});

const Actions = LineRowDefinition.fragment((h) => {
  const { first, last } = h.props;

  return Menu(h, {
    key: "actions",
    align: "start",
    groups: [
      {
        id: "line",
        items: [
          { value: "up", label: "Move up", icon: ArrowUp, disabled: first },
          { value: "down", label: "Move down", icon: ArrowDown, disabled: last },
          { value: "delete", label: "Delete line", icon: Trash2, danger: true },
        ],
      },
    ],
    onPick: (action) => LineRowMessage.PickedAction({ action }),
    trigger: (trigger) =>
      trigger({
        element: Button(h, {
          size: "icon-xs",
          variant: "ghost",
          class:
            "shrink-0 text-muted-foreground opacity-40 group-hover/line:opacity-100 max-md:opacity-100",
        })
          .attr("aria-label", "Line actions")
          .children(Icon(h, EllipsisVertical)),
      }),
  });
});

interface FigureCell {
  readonly figure: Figure;
  readonly label: string;
  readonly value: string;
  readonly placeholder?: string;
  readonly class?: string;
}

const FigureInput = LineRowDefinition.fragment((h, { figure, ...cell }: FigureCell) =>
  CellInput(h, {
    key: figure,
    props: { ...cell, figure: true },
    onEmit: {
      Drafted: ({ text }) => LineRowMessage.DraftedFigure({ figure, text }),
      Committed: ({ text }) => LineRowMessage.CommittedFigure({ figure, text }),
    },
  }),
);

const ACTIONS = {
  up: LineRowEvents.Moved({ by: -1 }),
  down: LineRowEvents.Moved({ by: 1 }),
  delete: LineRowEvents.Deleted(),
};

const isAction = Schema.is(Schema.Literals(["up", "down", "delete"]));

const SIZED = "shrink-0 max-md:w-auto max-md:min-w-0";

export const LineRow = LineRowDefinition.make({
  init: () => ({ live: {} }),
  update: ($, message) => {
    const { book } = $.reads;
    const { line } = $.props;

    const read = (figure: Figure, text: string): LiveLine | null => {
      if (figure === "unitPrice") {
        const unitPrice = parsePrice(text, moneyOf(book));

        return text.trim() !== "" && unitPrice === null ? null : { unitPrice };
      }

      const typed = figure === "quantity" ? parseQuantity(text) : parseMoney(book, text);

      return typed === null ? null : { [figure]: typed };
    };

    const settle = () =>
      $.evolve({ live: () => ({}) }).emit(LineRowEvents.Retotaled({ total: null }));

    const save = (payload: LineChange) =>
      $.run(
        UpdateLine.make({ params: { book: book.id, id: line.id }, payload }).pipe(
          Command.match({
            onSuccess: () => LineRowMessage.SettledSave(),
            onFailure: (problem) => LineRowMessage.FailedSave(describeFailure(problem)),
          }),
        ),
      );

    return LineRowMessage.match(message, {
      DraftedFigure: ({ figure, text }) => {
        if (text === null) {
          return settle();
        }

        const typed = read(figure, text);

        if (typed === null) {
          return $.model;
        }

        const live = { ...$.model.live, ...typed };

        return $.set({ live }).emit(
          LineRowEvents.Retotaled({ total: typedLine(line, live).lineTotal }),
        );
      },
      CommittedFigure: ({ figure, text }) => {
        const typed = read(figure, text);

        return typed === null ? settle() : save(typed);
      },
      CommittedText: ({ text }) => save({ text }),
      CommittedCode: ({ text }) => save({ code: textOrNull(text) }),
      PickedUnit: ({ unit }) => save({ unit }),
      PickedItemCategory: ({ category }) => save({ itemCategoryId: category }),
      PickedBudgetCategory: ({ category }) => save({ budgetCategoryId: category }),
      PickedAction: ({ action }) => (isAction(action) ? $.emit(ACTIONS[action]) : $.model),
      SettledSave: settle,
      FailedSave: (problem) => settle().run(notifyFailure(problem)),
    });
  },
  view: (h, { live }) => {
    const { groups, itemCategories, line, payeeId } = h.props;
    const { book } = h.reads;
    const { lineTotal } = typedLine(line, live);
    const mismatch = mismatchOf(line, live);

    const differs =
      mismatch === null ? "" : `Differs from quantity × price by ${money(book, mismatch)}`;

    return h.fieldset
      .class("group/line min-w-0 border-b px-1.5 py-1 hover:bg-muted/30")
      .attr("aria-label", line.text === "" ? "Line" : line.text)
      .children(
        h.div.class("flex items-center gap-1 max-md:flex-wrap").children(
          Actions(h),
          h.div.class("min-w-0 flex-1 max-md:basis-32").children(
            CellInput(h, {
              key: "text",
              props: { label: "Text", placeholder: "As printed", value: line.text },
              onEmit: {
                Drafted: constUndefined,
                Committed: ({ text }) => LineRowMessage.CommittedText({ text }),
              },
            }),
          ),
          h.div.class("w-24 shrink-0").children(
            CellInput(h, {
              key: "code",
              props: {
                label: "Code",
                placeholder: "Code",
                class: "text-xs tabular-nums",
                value: line.code ?? "",
              },
              onEmit: {
                Drafted: constUndefined,
                Committed: ({ text }) => LineRowMessage.CommittedCode({ text }),
              },
            }),
          ),
          h.span.class("hidden basis-full max-md:block").attr("aria-hidden", "true"),
          h.div.class(SIZED, "w-16 max-md:flex-1").children(
            FigureInput(h, {
              figure: "quantity",
              label: "Quantity",
              value: String(line.quantity),
            }),
          ),
          h.div.class(SIZED, "w-18 max-md:flex-1").children(
            UnitSelect(h, {
              key: "unit",
              value: line.unit,
              onPick: (unit) => LineRowMessage.PickedUnit({ unit }),
            }),
          ),
          h.div.class(SIZED, "w-22 max-md:flex-1").children(
            FigureInput(h, {
              figure: "unitPrice",
              label: "Unit price",
              placeholder: "Price",
              value:
                line.unitPrice === null
                  ? ""
                  : formatPrice(line.unitPrice, (amount) => money(book, amount)),
            }),
          ),
          h.div.class("relative", SIZED, "w-24 max-md:flex-[1.3]").children(
            FigureInput(h, {
              figure: "lineTotal",
              label: "Line total",
              class: cn(mismatch !== null && "pe-6"),
              value: money(book, lineTotal),
            }),
            mismatch === null
              ? null
              : h.span
                  .class("pointer-events-none absolute end-1.5 top-1.5")
                  .attrs({ role: "img", title: differs, "aria-label": differs })
                  .children(Icon(h, TriangleAlert, "size-4 text-warning")),
          ),
        ),
        h.div
          .class(
            "grid grid-cols-3 gap-1 ps-7 pe-0.5 max-md:grid-cols-2 max-md:ps-0 max-md:[&>:last-child]:col-span-2",
          )
          .children(
            ProductPicker(h, { props: { line, payeeId } }),
            ItemCategorySelect(h, {
              key: "item-category",
              categories: itemCategories,
              value: line.itemCategoryId,
              effective: line.effectiveItemCategoryId,
              onPick: (category) => LineRowMessage.PickedItemCategory({ category }),
            }),
            BudgetCategorySelect(h, {
              key: "budget-category",
              groups,
              value: line.budgetCategoryId,
              effective: line.effectiveBudgetCategory,
              onPick: (category) => LineRowMessage.PickedBudgetCategory({ category }),
            }),
          ),
      );
  },
});
