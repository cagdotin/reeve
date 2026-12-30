import type { Book } from "@reeve/contract";
import { BudgetCategoryMonth, Category } from "@reeve/contract";
import { CategoryTargets } from "@reeve/contract/catalog";
import { firstDay, lastDay } from "@reeve/contract/rules";
import { monthName } from "@reeve/contract/targets";
import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import type { View } from "effect/ui";
import { Command, Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { cn } from "@reeve/ui-next/cn";
import { BottomSheet } from "@reeve/ui-next/dialog";
import { Label } from "@reeve/ui-next/field";
import { Icon } from "@reeve/ui-next/icon";
import { ArrowRightLeft, Shield, Target } from "@reeve/ui-next/icons";
import { TextInput } from "@reeve/ui-next/input";
import { Spinner } from "@reeve/ui-next/spinner";
import { Switch } from "@reeve/ui-next/switch";
import { inBook } from "#api/book-data";
import { describeFailure, FailureSchema } from "#api/failure";
import { Money } from "#books/components/Money";
import { OpenBook } from "#books/components/OpenBook";
import { money, parseMoney } from "#books/format";
import { notifyFailure } from "#toasts/services/Notify";
import { TransactionList } from "#register/components/transaction-list";
import { ListTransactions } from "#register/queries/ListTransactions";
import { BudgetAskSchema } from "../ask.ts";
import { balanceMoves, rollover } from "../menus.ts";
import { SetBudget } from "../services/SetBudget.ts";
import { BalancePill } from "./BalancePill.ts";

const CategorySheetMessage = UiSchema.TaggedEnum({
  UpdatedBudgeted: { text: Schema.String },
  SubmittedBudgeted: {},
  ChangedBudgeted: {},
  FailedBudget: FailureSchema.fields,
  Asked: { ask: BudgetAskSchema },
  ToggledRollover: {},
  Closed: {},
});

type Message = typeof CategorySheetMessage.Type;

export const CategorySheetEvents = UiSchema.TaggedEnum({
  Closed: {},
  Asked: { ask: BudgetAskSchema },
});

const figure = (
  h: Html.H<Message>,
  book: Book,
  options: {
    readonly label: string;
    readonly total: number | null;
    readonly value: View.Content<Message>;
  },
) =>
  h.div
    .key(options.label)
    .class("flex flex-col gap-0.5")
    .children(
      h.dt.class("text-xs text-muted-foreground").children(options.label),
      h.dd.class("text-base").children(options.value),
      options.total === null
        ? null
        : h.dd
            .class("text-xs text-muted-foreground")
            .children(
              "With subcategories ",
              Money(h, book, { amount: options.total, tone: "none" }),
            ),
    );

const typedAmount = (book: Book, typed: string | null, budgeted: number) => {
  if (typed === null) {
    return budgeted;
  }

  return typed.trim() === "" ? 0 : parseMoney(book, typed);
};

const CategorySheetDefinition = Html.component({
  name: "CategorySheet",
  props: Schema.Struct({
    open: Schema.Boolean,
    category: Category,
    cell: BudgetCategoryMonth,
    month: Schema.String,
    hasChildren: Schema.Boolean,
    income: Schema.Boolean,
    tracking: Schema.Boolean,
    targets: Schema.NullOr(CategoryTargets),
  }),
  model: Schema.Struct({ typed: Schema.NullOr(Schema.String) }),
  message: CategorySheetMessage,
  events: CategorySheetEvents,
  reads: { book: OpenBook },
  queries: {
    transactions: {
      query: ListTransactions,
      args: ({ props, reads }) =>
        inBook(reads.book, {
          categories: [props.category.id],
          from: firstDay(props.month),
          to: lastDay(props.month),
          limit: 100,
        }),
    },
  },
  restore: false,
});

const figures = CategorySheetDefinition.fragment((h, canBudget: boolean) => {
  const { cell, hasChildren, income } = h.props;
  const { book } = h.reads;
  const plain = (amount: number) => Money(h, book, { amount, tone: "none" });
  const total = (amount: number) => (hasChildren ? amount : null);

  return h.dl.class("grid grid-cols-2 gap-3 rounded-xl border bg-background p-3").children(
    canBudget && hasChildren
      ? figure(h, book, {
          label: "Budgeted",
          total: cell.total.budgeted,
          value: plain(cell.budgeted),
        })
      : null,
    figure(h, book, {
      label: income ? "Received" : "Spent",
      total: total(cell.total.spent),
      value: plain(cell.spent),
    }),
    income
      ? null
      : figure(h, book, {
          label: "Balance",
          total: total(cell.total.balance),
          value: BalancePill(h, book, cell),
        }),
    cell.goal === null
      ? null
      : figure(h, book, { label: "Goal", total: null, value: plain(cell.goal) }),
  );
});

const budgetForm = CategorySheetDefinition.fragment((h, typed: string | null) => {
  const { category, cell } = h.props;
  const { book } = h.reads;
  const id = h.id("budgeted");
  const amount = typedAmount(book, typed, cell.budgeted);
  const shown = cell.budgeted === 0 ? "" : money(book, cell.budgeted);

  return h.form
    .class("grid gap-1.5")
    .on("submit", CategorySheetMessage.SubmittedBudgeted())
    .children(
      Label(h, "text-xs text-muted-foreground").attr("for", id).children("Budgeted"),
      h.div.class("flex gap-2").children(
        TextInput(h, {
          id,
          label: `${category.name} budgeted`,
          inputMode: "decimal",
          enterKeyHint: "done",
          selectsOnFocus: true,
          placeholder: money(book, 0),
          value: typed ?? shown,
          invalid: amount === null,
          class: "flex-1 text-right tabular-nums text-lg",
          onUpdate: (text) => CategorySheetMessage.UpdatedBudgeted({ text }),
        }),
        Button(h, {
          type: "submit",
          disabled: amount === null || amount === cell.budgeted,
          loading: h.isRunning(SetBudget),
        }).children("Save"),
      ),
    );
});

const targetSummary = CategorySheetDefinition.fragment((h) => {
  const { category, month, targets } = h.props;

  return h.section
    .class("flex items-start gap-3 rounded-xl border bg-background p-3")
    .attr("aria-label", "Targets")
    .children(
      Icon(
        h,
        Target,
        cn("mt-0.5 size-4 shrink-0", targets === null ? "text-muted-foreground" : "text-primary"),
      ),
      h.div
        .class("grid min-w-0 flex-1 gap-0.5")
        .children(
          h.span.class("text-sm font-medium").children("Target"),
          targets === null
            ? h.span
                .class("text-xs text-muted-foreground")
                .children("Say what this category needs, and reeve fills in the budget.")
            : h.ul
                .class("grid gap-0.5 text-xs text-muted-foreground")
                .children(
                  targets.sentences.map((sentence) => h.li.key(sentence).children(sentence)),
                ),
        ),
      Button(h, { variant: "outline" })
        .on(
          "click",
          CategorySheetMessage.Asked({
            ask: BudgetAskSchema.Targets({ request: { category, month } }),
          }),
        )
        .children(targets === null ? "Set a target" : "Edit"),
    );
});

const envelopeActions = CategorySheetDefinition.fragment((h) => {
  const { category, cell, month } = h.props;

  return h.div.class("grid gap-2").children(
    balanceMoves({ category, cell, month }).map(({ ask, label }) =>
      ask === null
        ? null
        : Button(h, { variant: "outline" })
            .key(label)
            .on("click", CategorySheetMessage.Asked({ ask }))
            .children(Icon(h, cell.balance > 0 ? ArrowRightLeft : Shield), label),
    ),
    Label(
      h,
      "flex items-center justify-between gap-3 rounded-xl border bg-background px-3 py-2.5 font-normal",
    ).children(
      "Rollover overspending",
      Switch(h, {
        checked: cell.carryover,
        onToggle: () => CategorySheetMessage.ToggledRollover(),
      }),
    ),
  );
});

const transactions = CategorySheetDefinition.fragment((h) =>
  h.section.class("grid gap-1.5").children(
    h.h3.class("text-xs font-medium text-muted-foreground").children("Transactions"),
    AsyncResult.match(h.queries.transactions, {
      onInitial: () => h.div.class("flex justify-center p-4").children(Spinner(h)),
      onFailure: ({ cause: _cause }) =>
        h.p
          .class("rounded-xl border border-dashed p-4 text-center text-sm text-muted-foreground")
          .children("These could not be loaded."),
      onSuccess: ({ value: { rows } }) =>
        rows.length === 0
          ? h.p
              .class(
                "rounded-xl border border-dashed p-4 text-center text-sm text-muted-foreground",
              )
              .children("None this month.")
          : h.div
              .class("overflow-hidden rounded-xl border bg-background")
              .children(TransactionList(h, { book: h.reads.book, rows, severalAccounts: true })),
    }),
  ),
);

export const CategorySheet = CategorySheetDefinition.make({
  init: () => ({ typed: null }),
  onPropsChange: ({ cell }, previous) =>
    cell.budgeted === previous.cell.budgeted ? undefined : CategorySheetMessage.ChangedBudgeted(),
  update: ($, message) =>
    CategorySheetMessage.match(message, {
      UpdatedBudgeted: ({ text }) => $.evolve({ typed: text }),
      SubmittedBudgeted: () => {
        const { category, cell, month } = $.props;
        const amount = typedAmount($.reads.book, $.model.typed, cell.budgeted);

        return amount === null || amount === cell.budgeted
          ? $.model
          : $.run(
              SetBudget.make({
                params: { book: $.reads.book.id, month, category: category.id },
                payload: { amount },
              }).pipe(
                Command.match({
                  onSuccess: () => Component.noop,
                  onFailure: (problem) =>
                    CategorySheetMessage.FailedBudget(describeFailure(problem)),
                }),
              ),
            );
      },
      ChangedBudgeted: () => $.evolve({ typed: null }),
      FailedBudget: (problem) => $.run(notifyFailure(problem)),
      Asked: ({ ask }) =>
        $.emit(CategorySheetEvents.Closed()).emit(CategorySheetEvents.Asked({ ask })),
      ToggledRollover: () => $.emit(CategorySheetEvents.Asked({ ask: rollover($.props) })),
      Closed: () => $.emit(CategorySheetEvents.Closed()),
    }),
  view: (h, { typed }) => {
    const { category, income, month, tracking } = h.props;
    const canBudget = !income || tracking;

    return BottomSheet(h, {
      key: "category",
      open: h.props.open,
      title: category.name,
      description: monthName(month),
      onClose: CategorySheetMessage.Closed(),
      children: [
        h.div
          .class("grid gap-4")
          .children(
            canBudget ? budgetForm(h, typed) : null,
            figures(h, canBudget),
            canBudget ? targetSummary(h) : null,
            tracking || income ? null : envelopeActions(h),
            transactions(h),
          ),
      ],
    });
  },
});
