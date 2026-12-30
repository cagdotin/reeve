import type { Book, BudgetMonth, BudgetView } from "@reeve/contract";
import { currentMonth, today } from "@reeve/contract/rules";
import { Schema } from "effect";
import type { Html as HtmlTypes } from "effect/ui/html";
import { Html } from "effect/ui/html";
import { ButtonLink } from "@reeve/ui-next/button";
import { cn } from "@reeve/ui-next/cn";
import { Icon } from "@reeve/ui-next/icon";
import { ArrowDownRight, ArrowUpRight, Minus } from "@reeve/ui-next/icons";
import { inBook } from "#api/book-data";
import { OpenBook } from "#books/components/OpenBook";
import { money } from "#books/format";
import { GetBudget } from "#budget/queries/GetBudget";
import { RefreshBook } from "#connection/services/RefreshBook";
import { AppRoute } from "#routes";
import { monthInsight } from "../insight.ts";
import type { Part } from "../insight.ts";
import { keyed } from "../markdown.ts";
import { RetryMessage } from "./retrying.ts";
import { WidgetResult } from "./widget-result.ts";

export const TONES = {
  positive: "text-success-foreground",
  negative: "text-destructive-foreground",
  neutral: "text-muted-foreground",
};

const ARROWS = { positive: ArrowUpRight, negative: ArrowDownRight, neutral: Minus };

const wordsOf = (book: Book, part: Part) => ("money" in part ? money(book, part.money) : part.text);

const sentence = <M>(h: HtmlTypes.H<M>, book: Book, parts: readonly Part[]) =>
  h.p.class("text-xl leading-[1.35] font-semibold tracking-[-0.01em]").children(
    keyed(parts, (part) => wordsOf(book, part)).map(({ key, value }) =>
      h.span
        .key(key)
        .class(value.tone === undefined || value.tone === "neutral" ? undefined : TONES[value.tone])
        .children(wordsOf(book, value)),
    ),
  );

const status = <M>(h: HtmlTypes.H<M>, book: Book, view: BudgetView, month: BudgetMonth) => {
  const insight = monthInsight(view, month, today());
  const toBudget = month.summary.type === "envelope" ? month.summary.toBudget : null;
  const uncategorized = view.uncategorized.count;
  const tone = TONES[insight.tone];
  const chip = { variant: "secondary", class: "gap-1.5" } as const;

  return h.div.class("flex min-h-0 flex-1 flex-col justify-between gap-6").children(
    h.div.class("flex flex-wrap items-center gap-2").children(
      ButtonLink(h, AppRoute.Budget.href(), {
        variant: "secondary",
        class: "gap-0 font-normal",
      }).children(
        "This month you are\u00A0",
        h.span.class(cn("font-semibold", tone)).children(insight.verdict),
      ),
      h.span
        .class("flex size-8 items-center justify-center rounded-lg bg-secondary")
        .children(Icon(h, ARROWS[insight.tone], cn("size-4", tone))),
    ),
    h.div
      .class("grid gap-3")
      .children(
        h.div
          .class("text-xs font-medium text-muted-foreground")
          .children("What you need to know today"),
        sentence(h, book, insight.sentence),
        h.div
          .class("flex flex-wrap gap-1.5 pt-1")
          .children(
            toBudget === null
              ? null
              : ButtonLink(h, AppRoute.Budget.href(), chip).children(
                  "To budget ",
                  h.span
                    .class(toBudget < 0 ? TONES.negative : TONES.positive)
                    .children(money(book, toBudget)),
                ),
            uncategorized === 0
              ? null
              : ButtonLink(
                  h,
                  AppRoute.Register.href({ params: { account: "uncategorized" } }),
                  chip,
                ).children(
                  "Uncategorized ",
                  h.span.class("text-warning-foreground").children(String(uncategorized)),
                ),
          ),
      ),
  );
};

export const MonthStatus = Html.component({
  name: "MonthStatus",
  model: Schema.Null,
  message: RetryMessage,
  reads: { book: OpenBook },
  queries: {
    budget: {
      query: GetBudget,
      args: ({ reads }) => inBook(reads.book, { month: currentMonth(), count: 1 }),
    },
  },
}).make({
  init: () => null,
  update: { ClickedRetry: ($) => $.run(RefreshBook.make()) },
  view: (h) =>
    WidgetResult(h, {
      result: h.queries.budget,
      target: null,
      onRetry: RetryMessage.ClickedRetry(),
      children: (view) => view.months.map((month) => status(h, h.reads.book, view, month)),
    }),
});
