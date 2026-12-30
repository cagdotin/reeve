import { CategoryGroup } from "@reeve/contract";
import { Receipt } from "@reeve/contract/catalog";
import { Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { FailureSchema } from "#api/failure";
import { reported } from "#api/reported";
import { OpenBook } from "#books/components/OpenBook";
import { notifyFailure } from "#toasts/services/Notify";
import { UpdateLine } from "../services/UpdateLine.ts";
import { BudgetCategorySelect } from "./line-selects.ts";

const CategoriesStepMessage = UiSchema.TaggedEnum({
  PickedCategory: { line: Schema.String, category: Schema.NullOr(Schema.String) },
  FailedWrite: FailureSchema.fields,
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
        UpdateLine.make({
          params: { book: $.reads.book.id, id: line },
          payload: { budgetCategoryId: category },
        }).pipe(Command.match(reported(CategoriesStepMessage.FailedWrite))),
      ),
    FailedWrite: ($, problem) => $.run(notifyFailure(problem)),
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
              .class("flex items-center gap-2 text-[13px]")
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
