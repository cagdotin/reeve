import { CategoryGroup } from "@reeve/contract";
import { Receipt } from "@reeve/contract/catalog";
import { Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { writeAt } from "#api/book-data";
import { UpdateReceipt } from "#api/operations";
import { OpenBook } from "#books/components/OpenBook";
import { BudgetCategorySelect } from "./line-selects.ts";

const CategoriesStepMessage = UiSchema.TaggedEnum({
  PickedCategory: { line: Schema.String, category: Schema.NullOr(Schema.String) },
});

const allCategorized = (lines: number) => {
  if (lines === 0) {
    return "No lines to categorize yet.";
  }
  return lines === 1
    ? "Its line has a budget category."
    : `All ${lines} lines have a budget category.`;
};

export const CategoriesStep = Html.component({
  name: "CategoriesStep",
  props: Schema.Struct({ receipt: Receipt, groups: Schema.Array(CategoryGroup) }),
  model: Schema.Null,
  message: CategoriesStepMessage,
  reads: { book: OpenBook },
}).make({
  init: () => null,
  update: {
    PickedCategory: ($, { category, line }) =>
      $.run(
        UpdateReceipt.make(
          writeAt($.reads.book, $.props.receipt.id, {
            lines: [{ id: line, budgetCategoryId: category }],
          }),
        ).pipe(Command.asNoop),
      ),
  },
  view: (h) => {
    const { lines } = h.props.receipt;
    const unresolved = lines.filter(
      ({ effectiveBudgetCategoryId }) => effectiveBudgetCategoryId === null,
    );
    return unresolved.length === 0
      ? h.p.class("text-xs text-muted-foreground").children(allCategorized(lines.length))
      : h.div.class("grid gap-1").children(
          unresolved.map((line) =>
            h.div
              .key(line.id)
              .class("flex items-center gap-2 text-sm")
              .children(
                h.span.class("min-w-0 flex-1 truncate").children(line.text),
                BudgetCategorySelect(h, {
                  key: line.id,
                  groups: h.props.groups,
                  value: line.budgetCategoryId,
                  effective: line.effectiveBudgetCategory,
                  class: "w-44 border-input bg-background not-dark:bg-background",
                  onPick: (category) =>
                    CategoriesStepMessage.PickedCategory({ line: line.id, category }),
                }),
              ),
          ),
        );
  },
});
