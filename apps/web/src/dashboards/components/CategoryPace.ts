import { currentMonth } from "@reeve/contract/rules";
import type { BudgetView } from "@reeve/contract";
import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { cn } from "@reeve/ui/cn";
import { inBook } from "#api/book-data";
import { GetBudget } from "#api/operations";
import { OpenBook } from "#books/components/OpenBook";
import { categoryFigure } from "#budget/figure";
import { budgetPane, BudgetRequestSchema } from "#budget/request";
import { RefreshBook } from "#connection/services/RefreshBook";
import { Pane } from "#pane/components/Pane";
import { categoryPaces } from "../insight.ts";
import type { CategoryPace as Pace } from "../insight.ts";
import { Meter } from "./Meter.ts";
import { TONES } from "./MonthStatus.ts";
import { WidgetResult } from "./widget-result.ts";

const DEFAULT_LIMIT = 14;

const CategoryPaceMessage = UiSchema.TaggedEnum({
  ClickedRetry: {},
  ClickedCategory: { id: Schema.String },
});

const toneOf = ({ over, percent }: Pace) => {
  if (percent === null) {
    return "text-muted-foreground";
  }
  return over ? TONES.negative : TONES.positive;
};

const pacesIn = (view: BudgetView, limit: number) =>
  view.months.flatMap((month) => categoryPaces(view, month)).slice(0, limit);

const figureIn = ({ groups, months }: BudgetView, id: string) => {
  const group = groups.find(({ categories }) => categories.some((each) => each.id === id));
  const category = group?.categories.find((each) => each.id === id);
  const month = months[0]?.month;
  return group === undefined || category === undefined || month === undefined
    ? undefined
    : categoryFigure(group, category, month);
};

export const CategoryPace = Html.component({
  name: "CategoryPace",
  props: Schema.Struct({ limit: Schema.optional(Schema.Finite) }),
  model: Schema.Null,
  message: CategoryPaceMessage,
  reads: { book: OpenBook },
  queries: {
    budget: {
      query: GetBudget,
      args: ({ reads }) => inBook(reads.book, { month: currentMonth(), count: 1 }),
    },
  },
}).make({
  init: () => null,
  update: {
    ClickedRetry: ($) => $.run(RefreshBook.make()),
    ClickedCategory: ($, { id }) => {
      const view = AsyncResult.getOrElse($.queries.budget, () => null);
      const figure = view === null ? undefined : figureIn(view, id);
      return figure === undefined
        ? $.model
        : $.send(Pane, budgetPane.open(BudgetRequestSchema.Listing({ figure })));
    },
  },
  view: (h) => {
    const limit = h.props.limit ?? DEFAULT_LIMIT;
    return WidgetResult(h, {
      result: h.queries.budget,
      target: null,
      onRetry: CategoryPaceMessage.ClickedRetry(),
      children: (view) =>
        pacesIn(view, limit).length === 0
          ? "Nothing budgeted or spent this month yet."
          : [
              h.div.class("@container min-h-0 flex-1 overflow-hidden").children(
                h.ul.class("grid gap-x-8 @lg:grid-cols-2").children(
                  pacesIn(view, limit).map((pace) =>
                    h.li
                      .key(pace.id)
                      .class("border-b last:border-b-0")
                      .children(
                        h.button
                          .class(
                            "flex h-9 w-full items-center gap-2 text-start text-[13px] outline-none hover:text-foreground focus-visible:underline",
                          )
                          .attr("type", "button")
                          .on("click", CategoryPaceMessage.ClickedCategory({ id: pace.id }))
                          .children(
                            h.span.class("min-w-0 flex-1 truncate").children(pace.name),
                            h.span
                              .class(cn("w-11 text-end text-[13px] tabular-nums", toneOf(pace)))
                              .children(pace.percent === null ? "–" : `${pace.percent}%`),
                            Meter(h, {
                              percent: pace.percent ?? 0,
                              over: pace.over,
                              class: "max-sm:hidden",
                            }),
                          ),
                      ),
                  ),
                ),
              ),
            ],
    });
  },
});
