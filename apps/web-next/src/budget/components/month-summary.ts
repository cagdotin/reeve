import type { Book, BudgetMonth, EnvelopeSummary, TrackingSummary } from "@reeve/contract";
import { monthName } from "@reeve/contract/targets";
import type { Html } from "effect/ui/html";
import { cn } from "@reeve/ui-next/cn";
import { Icon } from "@reeve/ui-next/icon";
import { Ellipsis } from "@reeve/ui-next/icons";
import { Money } from "#books/components/Money";
import { NotesButton } from "#notes/components/NotesButton";
import type { BudgetAsk } from "../ask.ts";
import { monthMenu, toBudgetMenu } from "../menus.ts";
import { AskMenu } from "./AskMenu.ts";

export interface MonthSummaryOptions<M> {
  readonly book: Book;
  readonly month: BudgetMonth;
  readonly onAsk: (ask: BudgetAsk) => M;
}

const toBudgetTone = (toBudget: number) => {
  if (toBudget < 0) {
    return "bg-destructive/10 text-destructive-foreground";
  }

  return toBudget > 0 ? "bg-success/10 text-success-foreground" : "bg-muted text-muted-foreground";
};

const envelope = <M>(
  h: Html.H<M>,
  summary: EnvelopeSummary,
  { book, month, onAsk }: MonthSummaryOptions<M>,
) => {
  const line = (label: string, amount: number) => [
    h.dt.key(label).class("text-muted-foreground").children(label),
    Money(h, book, { amount, tone: "none", class: "text-right" }).key(`${label}:amount`),
  ];

  return h.div.class("flex items-center gap-3").children(
    h.dl
      .class("grid flex-1 grid-cols-[1fr_auto] gap-x-3 text-xs")
      .children([
        ...line("Available funds", summary.income),
        ...line("Overspent last month", -summary.lastMonthOverspent),
        ...line("Budgeted", summary.totalBudgeted),
        ...line("For next month", -summary.hold),
      ]),
    AskMenu(h, {
      key: `to-budget:${month.month}`,
      align: "end",
      groups: toBudgetMenu(month.month, summary),
      onAsk,
      trigger: (trigger) =>
        trigger({
          element: h.button
            .class(
              cn(
                "flex min-w-28 cursor-pointer flex-col items-center rounded-lg px-3 py-1.5 outline-none hover:brightness-95 focus-visible:ring-2 focus-visible:ring-ring",
                toBudgetTone(summary.toBudget),
              ),
            )
            .attr("type", "button")
            .children(
              h.span
                .class("text-[11px]")
                .children(summary.toBudget < 0 ? "Overbudgeted" : "To Budget"),
              " ",
              Money(h, book, {
                amount: summary.toBudget,
                tone: "none",
                class: "text-base font-semibold",
              }),
            ),
        }),
    }),
  );
};

const tracking = <M>(h: Html.H<M>, book: Book, summary: TrackingSummary) => {
  const plain = (amount: number) => Money(h, book, { amount, tone: "none", class: "text-right" });

  const saved = (amount: number) => Money(h, book, { amount, class: "text-right font-medium" });

  return h.dl
    .class("grid grid-cols-[1fr_auto_auto] gap-x-3 gap-y-0.5 text-xs")
    .children(
      h.span,
      h.span.class("text-right text-muted-foreground").children("Budgeted"),
      h.span.class("text-right text-muted-foreground").children("Actual"),
      h.dt.class("text-muted-foreground").children("Income"),
      plain(summary.budgetedIncome),
      plain(summary.income),
      h.dt.class("text-muted-foreground").children("Expenses"),
      plain(summary.budgetedExpenses),
      plain(summary.spent),
      h.dt.class("font-medium").children("Saved"),
      saved(summary.budgetedSaved),
      saved(summary.saved),
    );
};

export const MonthSummary = <M>(h: Html.H<M>, options: MonthSummaryOptions<M>) => {
  const { book, month, onAsk } = options;
  const { summary } = month;
  const name = monthName(month.month);

  return h.div.class("group/row flex flex-col gap-1.5").children(
    h.div.class("flex items-center gap-1").children(
      h.span.class("flex-1 text-sm font-semibold").children(name),
      NotesButton(h, {
        key: `note:${month.month}`,
        props: { id: `budget-${month.month}`, note: month.note },
      }),
      AskMenu(h, {
        key: `actions:${month.month}`,
        align: "end",
        groups: monthMenu(month),
        onAsk,
        trigger: (trigger) =>
          trigger({
            element: h.button
              .class(
                "flex size-6 cursor-pointer items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring",
              )
              .attrs({ type: "button", "aria-label": `${name} actions` })
              .children(Icon(h, Ellipsis, "size-3.5")),
          }),
      }),
    ),
    summary.type === "envelope" ? envelope(h, summary, options) : tracking(h, book, summary),
  );
};
