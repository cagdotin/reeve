import { Book, CategoryGroup } from "@reeve/contract";
import { ItemCategory, ReceiptLine } from "@reeve/contract/catalog";
import { Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui/button";
import { LabeledField, TextField } from "@reeve/ui/field";
import { Icon } from "@reeve/ui/icon";
import { ArrowDown, ArrowUp, Trash2 } from "@reeve/ui/icons";
import { ChoicePicker } from "@reeve/ui/picker";
import { writeAt } from "#api/book-data";
import { describeFailure } from "#api/failure";
import { whenDone } from "#api/operation";
import { TryUpdateReceipt, UpdateReceipt } from "#api/operations";
import { money } from "#books/format";
import { CategorySelect } from "#categories/components/CategorySelect";
import { Pane, PaneMessage } from "#pane/components/Pane";
import { PaneFrame } from "#pane/components/PaneFrame";
import { PaneActions, PaneField, PaneSection } from "#pane/form";
import { ProductPicker } from "#products/components/ProductPicker";
import {
  draftMismatch,
  isLineEdited,
  lineChanges,
  LineDraftSchema,
  lineDraftOf,
  lineProblem,
  withFigure,
} from "../line-draft.ts";
import { beforeWhenMoved } from "../line-order.ts";
import { itemCategoryItems } from "../measures.ts";
import { UnitSelect } from "./line-selects.ts";

export const LineEditorMessage = UiSchema.TaggedEnum({
  UpdatedDraft: { draft: LineDraftSchema },
  RequestedSave: {},
  ClickedCancel: {},
  ClickedMove: { by: Schema.Literals([-1, 1]) },
  ClickedDelete: {},
  SucceededSave: {},
  FailedSave: { message: Schema.String },
  DeletedLine: {},
});

const LineEditorDefinition = Html.component({
  name: "LineEditor",
  props: Schema.Struct({
    book: Book,
    line: ReceiptLine,
    payeeId: Schema.NullOr(Schema.String),
    order: Schema.Array(Schema.String),
    groups: Schema.Array(CategoryGroup),
    itemCategories: Schema.Array(ItemCategory),
  }),
  model: Schema.Struct({ opened: LineDraftSchema, draft: LineDraftSchema }),
  message: LineEditorMessage,
  reads: {
    pane: {
      provider: Pane,
      report: ({ draft, opened }) => ({ dirty: isLineEdited(draft, opened) }),
      onChange: ({ saveAsked }) => (saveAsked ? LineEditorMessage.RequestedSave() : undefined),
    },
  },
});

const MoveButton = LineEditorDefinition.fragment((h, by: -1 | 1) => {
  const { line, order } = h.props;
  const label = by === -1 ? "Move line up" : "Move line down";
  const isLast = order.at(by === -1 ? 0 : -1) === line.id;
  return Button(h, { size: "icon", variant: "ghost", disabled: isLast })
    .attrs({ "aria-label": label, title: label })
    .on("click", LineEditorMessage.ClickedMove({ by }))
    .children(Icon(h, by === -1 ? ArrowUp : ArrowDown));
});

export const LineEditor = LineEditorDefinition.make({
  init: ({ props }) => {
    const opened = lineDraftOf(props.book, props.line);
    return { opened, draft: opened };
  },
  update: ($, message) => {
    const { book, line, order } = $.props;
    const { draft, opened } = $.model;
    return LineEditorMessage.match(message, {
      UpdatedDraft: (event) => $.evolve({ draft: event.draft }),
      RequestedSave: () => {
        const problem = lineProblem(book, draft);
        return problem === null
          ? $.send(Pane, PaneMessage.StartedSave()).run(
              TryUpdateReceipt.make(
                writeAt(book, line.receiptId, {
                  lines: [{ id: line.id, ...lineChanges(book, draft, opened) }],
                }),
              ).pipe(
                Command.match({
                  onSuccess: () => LineEditorMessage.SucceededSave(),
                  onFailure: (failure) =>
                    LineEditorMessage.FailedSave({ message: describeFailure(failure).message }),
                }),
              ),
            )
          : $.send(Pane, PaneMessage.FailedSave({ message: problem }));
      },
      ClickedCancel: () => $.send(Pane, PaneMessage.CancelledEditor()),
      ClickedMove: ({ by }) => {
        const before = beforeWhenMoved(order, line.id, by);
        return before === undefined
          ? $.model
          : $.run(
              UpdateReceipt.make(
                writeAt(book, line.receiptId, { lines: [{ id: line.id, before }] }),
              ).pipe(Command.asNoop),
            );
      },
      ClickedDelete: () =>
        $.run(
          UpdateReceipt.make(writeAt(book, line.receiptId, { removeLines: [line.id] })).pipe(
            Command.map(whenDone(() => LineEditorMessage.DeletedLine())),
          ),
        ),
      SucceededSave: () => $.send(Pane, PaneMessage.SucceededSave()),
      FailedSave: (problem) => $.send(Pane, PaneMessage.FailedSave(problem)),
      DeletedLine: () => $.send(Pane, PaneMessage.CancelledEditor()),
    });
  },
  view: (h, { draft }) => {
    const { pane } = h.reads;
    const { book, groups, itemCategories, line, payeeId } = h.props;
    const formId = h.id("form");
    const mismatch = draftMismatch(book, draft);
    const updated = (next: typeof draft) => LineEditorMessage.UpdatedDraft({ draft: next });
    const changed = (change: Partial<typeof draft>) => updated({ ...draft, ...change });
    const inherited = itemCategories.find(({ id }) => id === line.effectiveItemCategoryId)?.name;

    return PaneFrame(h, {
      props: { title: line.text === "" ? "Line" : line.text },
      slots: {
        actions: h.div.class("contents").children(MoveButton(h, -1), MoveButton(h, 1)),
        body: h.div.class("grid gap-6").children(
          h.form
            .id(formId)
            .class("grid gap-4")
            .on("submit", LineEditorMessage.RequestedSave())
            .children(
              h.div.class("grid grid-cols-[minmax(0,1fr)_7rem] gap-3").children(
                TextField(h, "As printed", {
                  value: draft.text,
                  onUpdate: (text) => changed({ text }),
                }),
                TextField(h, "Code", {
                  value: draft.code,
                  onUpdate: (code) => changed({ code }),
                }),
              ),
              h.div.class("grid grid-cols-2 gap-3").children(
                TextField(h, "Quantity", {
                  inputMode: "decimal",
                  value: draft.quantity,
                  onUpdate: (quantity) => updated(withFigure(book, draft, { quantity })),
                }),
                LabeledField(h, "Unit", () =>
                  h.div.class("w-full").children(
                    UnitSelect(h, {
                      key: "unit",
                      value: draft.unit,
                      onPick: (unit) => changed({ unit }),
                    }),
                  ),
                ),
                TextField(h, "Unit price", {
                  inputMode: "decimal",
                  value: draft.price,
                  onUpdate: (price) => updated(withFigure(book, draft, { price })),
                }),
                TextField(
                  h,
                  "Line total",
                  {
                    inputMode: "decimal",
                    value: draft.total,
                    onUpdate: (total) => changed({ total }),
                  },
                  mismatch === null
                    ? null
                    : h.span
                        .class("text-xs text-warning-foreground")
                        .children(`Differs from quantity × price by ${money(book, mismatch)}`),
                ),
              ),
              LabeledField(h, "Category", () =>
                h.div.class("w-full").children(
                  CategorySelect(h, {
                    key: "budget-category",
                    label: "Category",
                    class: "w-full",
                    placeholder:
                      line.effectiveBudgetCategory === null || line.budgetCategoryId !== null
                        ? "Choose a category"
                        : `${line.effectiveBudgetCategory}, from the item category`,
                    groups,
                    value: draft.budgetCategoryId,
                    onPick: (budgetCategoryId) => changed({ budgetCategoryId }),
                  }),
                ),
              ),
              LabeledField(h, "Item category", () =>
                h.div.class("w-full").children(
                  ChoicePicker(h, {
                    key: "item-category",
                    props: {
                      label: "Item category",
                      placeholder:
                        inherited === undefined || line.itemCategoryId !== null
                          ? "None"
                          : `${inherited}, from the product`,
                      none: "None of its own",
                      class: "w-full",
                      items: itemCategoryItems(itemCategories),
                      value: draft.itemCategoryId,
                    },
                    onEmit: { Picked: ({ value }) => changed({ itemCategoryId: value }) },
                  }),
                ),
              ),
            ),
          PaneSection(h, {
            title: "Product",
            children: [
              PaneField(
                h,
                "Saved as you pick it",
                ProductPicker(h, { props: { line, payeeId, class: "border-input" } }),
              ),
            ],
          }),
        ),
        footer: PaneActions(h, {
          start: [
            Button(h, {
              variant: "ghost",
              class: "text-destructive-foreground",
              loading: h.isRunning(UpdateReceipt),
            })
              .attr("aria-label", "Delete line")
              .on("click", LineEditorMessage.ClickedDelete())
              .children(Icon(h, Trash2), h.span.class("max-sm:hidden").children("Delete")),
          ],
          children: [
            Button(h, { variant: "ghost" })
              .on("click", LineEditorMessage.ClickedCancel())
              .children("Cancel"),
            Button(h, { type: "submit", loading: pane.saving })
              .attr("form", formId)
              .children("Save"),
          ],
        }),
      },
    });
  },
});
