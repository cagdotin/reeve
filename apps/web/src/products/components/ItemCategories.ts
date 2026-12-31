import type { CategoryGroup } from "@reeve/contract";
import type { ItemCategory } from "@reeve/contract/catalog";
import { Schema } from "effect";
import { constUndefined } from "effect/Function";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, UiSchema } from "effect/ui";
import { Html, HtmlCommand } from "effect/ui/html";
import { Button } from "@reeve/ui/button";
import { Dialog } from "@reeve/ui/dialog";
import { Icon } from "@reeve/ui/icon";
import {
  ArrowDown,
  ArrowUp,
  Ellipsis,
  IndentDecrease,
  IndentIncrease,
  Plus,
  Trash2,
  X,
} from "@reeve/ui/icons";
import { Input, inputClass } from "@reeve/ui/input";
import { Menu } from "@reeve/ui/menu";
import { writeTo } from "#api/book-data";
import { describeFailure, FailureSchema } from "#api/failure";
import { reported } from "#api/reported";
import { OpenBook } from "#books/components/OpenBook";
import { ListCategories } from "#categories/queries/ListCategories";
import { CellInput } from "#components/CellInput";
import { BudgetCategorySelect } from "#receipts/components/line-selects";
import { notifyFailure } from "#toasts/services/Notify";
import { categoryMoves } from "../category-moves.ts";
import type { CategoryMove } from "../category-moves.ts";
import { ListItemCategories } from "../queries/ListItemCategories.ts";
import { CreateItemCategory } from "../services/CreateItemCategory.ts";
import { DeleteItemCategory } from "../services/DeleteItemCategory.ts";
import { MoveItemCategory } from "../services/MoveItemCategory.ts";
import { UpdateItemCategory } from "../services/UpdateItemCategory.ts";

const ItemCategoriesMessage = UiSchema.TaggedEnum({
  CommittedName: { id: Schema.String, name: Schema.String },
  PickedBudgetCategory: { id: Schema.String, category: Schema.NullOr(Schema.String) },
  ClickedAddInside: { id: Schema.String },
  ClickedMove: {
    id: Schema.String,
    parentId: Schema.NullOr(Schema.String),
    before: Schema.NullOr(Schema.String),
  },
  ClickedDelete: { id: Schema.String },
  ClearedParent: {},
  UpdatedName: { name: Schema.String },
  Submitted: {},
  SucceededCreate: {},
  FailedWrite: FailureSchema.fields,
  Closed: {},
});

export const ItemCategoriesEvents = UiSchema.TaggedEnum({ Closed: {} });

const ItemCategoriesDefinition = Html.component({
  name: "ItemCategoriesDialog",
  model: Schema.Struct({ parent: Schema.NullOr(Schema.String), name: Schema.String }),
  message: ItemCategoriesMessage,
  events: ItemCategoriesEvents,
  reads: { book: OpenBook },
  queries: {
    categories: {
      query: ListItemCategories,
      args: ({ reads }) => ({ params: { book: reads.book.id } }),
    },
    groups: { query: ListCategories, args: ({ reads }) => ({ params: { book: reads.book.id } }) },
  },
});

const NewName = Html.ref("NewItemCategory", "input");

const Row = ItemCategoriesDefinition.fragment(
  (
    h,
    category: ItemCategory,
    all: { categories: readonly ItemCategory[]; groups: readonly CategoryGroup[] },
  ) => {
    const { id, name } = category;
    const moves = categoryMoves(all.categories, category);
    const { above, parent } = moves;

    const effective = all.groups
      .flatMap((group) => group.categories)
      .find((each) => each.id === category.effectiveBudgetCategoryId);

    const moved = (move: CategoryMove | null) =>
      move === null ? undefined : ItemCategoriesMessage.ClickedMove({ id, ...move });

    const picks = new Map<string, typeof ItemCategoriesMessage.Type | undefined>([
      ["add", ItemCategoriesMessage.ClickedAddInside({ id })],
      ["up", moved(moves.up)],
      ["down", moved(moves.down)],
      ["into", moved(moves.into)],
      ["out", moved(moves.out)],
      ["delete", ItemCategoriesMessage.ClickedDelete({ id })],
    ]);

    return h.div
      .key(id)
      .class("group/cat flex items-center gap-2 border-b px-2 py-1 last:border-b-0")
      .children(
        h.div
          .class("min-w-0 flex-1")
          .style({ paddingInlineStart: `${category.depth * 1.25}rem` })
          .children(
            CellInput(h, {
              key: `name-${id}`,
              props: { label: "Name", value: name },
              onEmit: {
                Drafted: constUndefined,
                Committed: ({ text }) => ItemCategoriesMessage.CommittedName({ id, name: text }),
              },
            }),
          ),
        BudgetCategorySelect(h, {
          key: `budget-category-${id}`,
          groups: all.groups,
          class: "w-52 shrink-0",
          value: category.budgetCategoryId,
          effective: effective?.name ?? null,
          inheritLabel: parent === undefined ? "None" : `From ${parent.name}`,
          placeholder: "No budget category",
          onPick: (picked) => ItemCategoriesMessage.PickedBudgetCategory({ id, category: picked }),
        }),
        Menu(h, {
          key: `actions-${id}`,
          align: "end",
          groups: [
            { id: "add", items: [{ value: "add", label: "Add a category inside", icon: Plus }] },
            {
              id: "move",
              separated: true,
              items: [
                { value: "up", label: "Move up", icon: ArrowUp, disabled: moves.up === null },
                {
                  value: "down",
                  label: "Move down",
                  icon: ArrowDown,
                  disabled: moves.down === null,
                },
                {
                  value: "into",
                  label: `Move into ${above?.name ?? "the one above"}`,
                  icon: IndentIncrease,
                  disabled: moves.into === null,
                },
                {
                  value: "out",
                  label: `Move out of ${parent?.name ?? "its parent"}`,
                  icon: IndentDecrease,
                  disabled: moves.out === null,
                },
              ],
            },
            {
              id: "delete",
              separated: true,
              items: [{ value: "delete", label: "Delete", icon: Trash2, danger: true }],
            },
          ],
          onPick: (value) => picks.get(value),
          trigger: (trigger) =>
            trigger({
              element: Button(h, {
                size: "icon-xs",
                variant: "ghost",
                class: "text-muted-foreground",
              })
                .attr("aria-label", `${name} actions`)
                .children(Icon(h, Ellipsis)),
            }),
        }),
      );
  },
);

const NewCategory = ItemCategoriesDefinition.fragment(
  (h, name: string, parent: ItemCategory | undefined) =>
    h.form
      .class("flex flex-wrap items-center gap-2")
      .on("submit", ItemCategoriesMessage.Submitted())
      .children(
        parent === undefined
          ? null
          : h.span
              .class(
                "inline-flex h-8 items-center gap-1 rounded-lg border border-input bg-popover ps-2.5 pe-1 text-sm dark:bg-input/32",
              )
              .children(
                `Inside ${parent.name}`,
                Button(h, { size: "icon-xs", variant: "ghost", class: "text-muted-foreground" })
                  .attr("aria-label", "Add at the top level instead")
                  .on("click", ItemCategoriesMessage.ClearedParent())
                  .children(Icon(h, X)),
              ),
        Input(
          h,
          h.input
            .ref(NewName)
            .class(inputClass())
            .attrs({
              type: "text",
              autofocus: "",
              placeholder: "New item category",
              "aria-label": "New item category",
              "data-slot": "input",
            })
            .value(name)
            .on("input", ({ value }) => ItemCategoriesMessage.UpdatedName({ name: value })),
          "min-w-40 flex-1",
        ),
        Button(h, { type: "submit", variant: "outline", disabled: name.trim() === "" }).children(
          Icon(h, Plus),
          "Add",
        ),
      ),
);

const failed = Command.match(reported(ItemCategoriesMessage.FailedWrite));

export const ItemCategoriesDialog = ItemCategoriesDefinition.make({
  init: () => ({ parent: null, name: "" }),
  update: ($, message) => {
    const { book } = $.reads;
    const at = (id: string) => ({ book: book.id, id });

    return ItemCategoriesMessage.match(message, {
      CommittedName: ({ id, name }) =>
        name.trim() === ""
          ? $.model
          : $.run(
              UpdateItemCategory.make({ params: at(id), payload: { name: name.trim() } }).pipe(
                failed,
              ),
            ),
      PickedBudgetCategory: ({ category, id }) =>
        $.run(
          UpdateItemCategory.make({
            params: at(id),
            payload: { budgetCategoryId: category },
          }).pipe(failed),
        ),
      ClickedAddInside: ({ id }) =>
        $.evolve({ parent: id }).run(HtmlCommand.focus(NewName, () => Component.noop)),
      ClickedMove: ({ before, id, parentId }) =>
        $.run(
          MoveItemCategory.make({ params: at(id), payload: { parentId, before } }).pipe(failed),
        ),
      ClickedDelete: ({ id }) => $.run(DeleteItemCategory.make({ params: at(id) }).pipe(failed)),
      ClearedParent: () => $.evolve({ parent: null }),
      UpdatedName: ({ name }) => $.evolve({ name }),
      Submitted: () => {
        const name = $.model.name.trim();

        return name === ""
          ? $.model
          : $.run(
              CreateItemCategory.make(writeTo(book, { name, parentId: $.model.parent })).pipe(
                Command.match({
                  onSuccess: () => ItemCategoriesMessage.SucceededCreate(),
                  onFailure: (problem) =>
                    ItemCategoriesMessage.FailedWrite(describeFailure(problem)),
                }),
              ),
            );
      },
      SucceededCreate: () => $.evolve({ name: "" }),
      FailedWrite: (problem) => $.run(notifyFailure(problem)),
      Closed: () => $.emit(ItemCategoriesEvents.Closed()),
    });
  },
  view: (h, model) => {
    const categories = AsyncResult.getOrElse(h.queries.categories, () => []);
    const groups = AsyncResult.getOrElse(h.queries.groups, () => []);

    return Dialog(h, {
      key: "item-categories",
      open: true,
      class: "max-w-2xl",
      panelClass: "grid gap-3",
      title: "Item categories",
      description:
        "What things are (Dairy, Produce, Cleaning), apart from budget categories. A line takes the budget category of its nearest item category up the tree.",
      onClose: ItemCategoriesMessage.Closed(),
      children: [
        h.div.class("overflow-hidden rounded-lg border").children(
          categories.map((category) => Row(h, category, { categories, groups })),
          categories.length === 0
            ? h.p
                .class("p-4 text-center text-sm text-muted-foreground")
                .children("No item categories yet.")
            : null,
        ),
        NewCategory(
          h,
          model.name,
          categories.find(({ id }) => id === model.parent),
        ),
      ],
    });
  },
});
