import type {
  Book,
  BudgetCategoryMonth,
  BudgetGroupMonth,
  BudgetMonth,
  CategoryGroup,
} from "@reeve/contract";
import { BudgetView } from "@reeve/contract";
import { CategoryTargets } from "@reeve/contract/catalog";
import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { cn } from "@reeve/ui-next/cn";
import { Icon } from "@reeve/ui-next/icon";
import { ChevronRight, Target } from "@reeve/ui-next/icons";
import { Money } from "#books/components/Money";
import { OpenBook } from "#books/components/OpenBook";
import { CategoryRequestSchema } from "#categories/request";
import { targetsOf } from "#targets/category-targets";
import { BudgetAskEvents, BudgetAskSchema } from "../ask.ts";
import { FoldingSchema } from "../folding.ts";
import { categoryLine } from "../phone.ts";
import { isParent, shownGroups, treeRows } from "../tree.ts";
import type { TreeRow } from "../tree.ts";
import { BalancePill } from "./BalancePill.ts";
import { CategoryCard } from "./cards.ts";
import { CategorySheet } from "./CategorySheet.ts";
import { GroupCard } from "./GroupCard.ts";
import { MonthSummary } from "./month-summary.ts";

const NUMBER = "w-[4.25rem] shrink-0 text-right";

const PhoneBudgetMessage = UiSchema.TaggedEnum({
  Asked: { ask: BudgetAskSchema },
  OpenedCategory: { category: Schema.String },
  ClosedCategory: {},
});

type Message = typeof PhoneBudgetMessage.Type;

type H = Html.H<Message>;

const ask = (asked: typeof BudgetAskSchema.Type) => PhoneBudgetMessage.Asked({ ask: asked });

interface Phone {
  readonly book: Book;
  readonly month: BudgetMonth;
  readonly tracking: boolean;
  readonly targets: readonly CategoryTargets[];
}

interface Shown {
  readonly budgeted: number;
  readonly spent: number;
  readonly balance: number;
}

const columnHeader = (h: H, title: string, labels: readonly string[], className?: string) =>
  h.div
    .key(`columns:${title}`)
    .class(
      cn(
        "sticky top-(--sticky-top) z-10 flex items-center gap-1 border-y bg-background/95 py-1.5 ps-4 pe-3 text-[11px] text-muted-foreground backdrop-blur-sm",
        className,
      ),
    )
    .children(
      h.span.class("min-w-0 flex-1").children(title),
      labels.map((label) => h.span.key(label).class(NUMBER).children(label)),
    );

const twoFigures = (
  h: H,
  { book, tracking }: Phone,
  income: boolean,
  { budgeted, spent }: Shown,
  weight?: string,
) => [
  income && !tracking
    ? null
    : Money(h, book, {
        amount: budgeted,
        tone: "none",
        class: cn(NUMBER, "text-[13px]", weight),
      }),
  Money(h, book, {
    amount: spent,
    tone: "none",
    class: cn(NUMBER, "text-[13px]", !income && "text-muted-foreground", weight),
  }),
];

const groupFigures = (h: H, phone: Phone, income: boolean, total: BudgetGroupMonth | undefined) => {
  const shown = total ?? { budgeted: 0, spent: 0, balance: 0 };

  return [
    ...twoFigures(h, phone, income, shown, "font-medium"),
    income
      ? null
      : h.span.class(cn(NUMBER, "flex justify-end")).children(
          Money(h, phone.book, {
            amount: shown.balance,
            tone: "balance",
            class: "pe-1.5 text-[13px] font-medium",
          }),
        ),
  ];
};

const totals = (
  h: H,
  { book, tracking }: Phone,
  income: boolean,
  { total }: BudgetCategoryMonth,
) => {
  const plain = (amount: number, className?: string) =>
    Money(h, book, { amount, tone: "none", class: cn(NUMBER, className) });

  return h.span
    .class("flex items-center gap-1 text-[11px] text-muted-foreground")
    .children(
      income && !tracking ? null : plain(total.budgeted),
      plain(total.spent),
      income ? null : plain(total.balance, "pe-1.5"),
    );
};

const foldButton = (
  h: H,
  options: {
    readonly name: string;
    readonly collapsed: boolean;
    readonly class: string;
    readonly onToggle: Message;
  },
) =>
  h.button
    .class(options.class)
    .attrs({
      type: "button",
      "aria-expanded": options.collapsed ? "false" : "true",
      "aria-label": `${options.collapsed ? "Expand" : "Collapse"} ${options.name}`,
    })
    .on("click", options.onToggle)
    .children(
      Icon(h, ChevronRight, cn("size-4 transition-transform", !options.collapsed && "rotate-90")),
    );

const nameButton = (h: H, { category, hasChildren }: TreeRow, targeted: boolean) =>
  h.button
    .class(
      "flex min-h-12 min-w-0 flex-1 cursor-pointer flex-col justify-center py-1.5 pe-1 text-left leading-tight outline-none active:bg-muted/60 focus-visible:bg-muted/60",
    )
    .attr("type", "button")
    .children(
      h.span.class("flex min-w-0 items-center gap-1").children(
        h.span.class("line-clamp-2 text-sm break-words").children(category.name),
        targeted
          ? Icon(h, Target, "size-3.5 shrink-0 text-primary").attrs({
              "aria-hidden": undefined,
              "aria-label": "Has a target",
            })
          : null,
      ),
      hasChildren
        ? h.span.class("truncate text-[11px] text-muted-foreground").children("incl. subcategories")
        : null,
    );

const categoryItem = (h: H, phone: Phone, group: CategoryGroup, row: TreeRow) => {
  const { book, month, targets, tracking } = phone;
  const { category, collapsed, hasChildren, level } = row;
  const { isIncome } = group;
  const cell = month.categories.find(({ id }) => id === category.id);
  const own = targetsOf(targets, category.id);

  return cell === undefined
    ? null
    : h.div
        .key(category.id)
        .class(cn("flex items-stretch border-b", category.hidden && "opacity-60"))
        .style({ paddingInlineStart: `${0.5 + level * 0.875}rem` })
        .children(
          hasChildren
            ? foldButton(h, {
                name: category.name,
                collapsed,
                class:
                  "flex w-8 shrink-0 cursor-pointer items-center justify-center text-muted-foreground",
                onToggle: ask(BudgetAskSchema.FoldRow({ category: category.id })),
              })
            : h.span.class("w-8 shrink-0"),
          CategoryCard(h, {
            key: `card:${category.id}`,
            category,
            group,
            level,
            maxDepth: book.settings.categoryDepth,
            months: [month.month],
            month: month.month,
            canTarget: !isIncome || tracking,
            targeted: own !== null,
            onAsk: ask,
            trigger: nameButton(h, row, own !== null),
          }),
          h.button
            .class(
              "flex shrink-0 cursor-pointer flex-col items-end justify-center gap-0.5 py-1.5 pe-3 outline-none active:bg-muted/60 focus-visible:bg-muted/60",
            )
            .attrs({
              type: "button",
              "aria-label": categoryLine(book, { name: category.name, income: isIncome, cell }),
            })
            .on("click", PhoneBudgetMessage.OpenedCategory({ category: category.id }))
            .children(
              h.span
                .class("flex items-center gap-1")
                .children(
                  twoFigures(h, phone, isIncome, cell),
                  isIncome
                    ? null
                    : h.span
                        .class(cn(NUMBER, "flex justify-end"))
                        .children(BalancePill(h, book, cell)),
                ),
              hasChildren ? totals(h, phone, isIncome, cell) : null,
            ),
        );
};

const groupSection = (
  h: H,
  phone: Phone,
  options: {
    readonly group: CategoryGroup;
    readonly collapsed: boolean;
    readonly rows: readonly TreeRow[];
  },
) => {
  const { collapsed, group, rows } = options;
  const { month } = phone;

  return h.section
    .key(group.id)
    .attr("aria-label", group.name)
    .children(
      h.div.class("flex min-h-11 items-center gap-1 border-b ps-2 pe-3").children(
        foldButton(h, {
          name: group.name,
          collapsed,
          class:
            "flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground",
          onToggle: ask(BudgetAskSchema.FoldGroup({ group: group.id })),
        }),
        GroupCard(h, {
          key: `group:${group.id}`,
          props: { group, months: [month.month], named: true },
          onEmit: { Asked: (event) => ask(event.ask) },
        }),
        groupFigures(
          h,
          phone,
          group.isIncome,
          month.groups.find(({ id }) => id === group.id),
        ),
      ),
      collapsed ? null : rows.map((row) => categoryItem(h, phone, group, row)),
    );
};

export const PhoneBudget = Html.component({
  name: "PhoneBudget",
  props: Schema.Struct({
    view: BudgetView,
    targets: Schema.Array(CategoryTargets),
    showHidden: Schema.Boolean,
    folding: FoldingSchema,
  }),
  model: Schema.Struct({ category: Schema.NullOr(Schema.String), open: Schema.Boolean }),
  message: PhoneBudgetMessage,
  events: BudgetAskEvents,
  reads: { book: OpenBook },
  restore: false,
}).make({
  init: () => ({ category: null, open: false }),
  update: {
    Asked: ($, { ask: asked }) => $.emit(BudgetAskEvents.Asked({ ask: asked })),
    OpenedCategory: ($, { category }) => $.evolve({ category, open: true }),
    ClosedCategory: ($) => $.evolve({ open: false }),
  },
  view: (h, { category: shown, open }) => {
    const { folding, showHidden, targets, view } = h.props;
    const { book } = h.reads;
    const [month] = view.months;

    if (month === undefined) {
      return h.div;
    }

    const tracking = view.budgetType === "tracking";
    const phone: Phone = { book, month, tracking, targets };
    const groups = shownGroups(view.groups, showHidden);
    const spending = groups.filter(({ isIncome }) => !isIncome);
    const earning = groups.filter(({ isIncome }) => isIncome);

    const sectionOf = (group: CategoryGroup) =>
      groupSection(h, phone, {
        group,
        collapsed: folding.groups.includes(group.id),
        rows: treeRows(group, showHidden, folding.rows),
      });

    const home = view.groups.find(({ categories }) => categories.some(({ id }) => id === shown));
    const opened = home?.categories.find(({ id }) => id === shown);
    const cell = month.categories.find(({ id }) => id === shown);

    return h.div.children(
      h.div
        .key("summary")
        .class("border-b px-4 py-3")
        .children(MonthSummary(h, { book, month, onAsk: ask })),
      spending.length === 0 ? null : columnHeader(h, "Category", ["Budgeted", "Spent", "Balance"]),
      spending.map(sectionOf),
      earning.length === 0
        ? null
        : columnHeader(h, "Income", tracking ? ["Budgeted", "Received"] : ["Received"], "mt-4"),
      earning.map(sectionOf),
      groups.length === 0
        ? h.div
            .key("empty")
            .class("p-8 text-center text-sm text-muted-foreground")
            .children(
              "No categories yet. ",
              Button(h, { variant: "link" })
                .on(
                  "click",
                  ask(BudgetAskSchema.Category({ request: CategoryRequestSchema.CreatingGroup() })),
                )
                .children("Add a group"),
            )
        : null,
      home === undefined || opened === undefined || cell === undefined
        ? null
        : CategorySheet(h, {
            key: `sheet:${opened.id}`,
            props: {
              open,
              category: opened,
              cell,
              month: month.month,
              hasChildren: isParent(view.groups, opened.id),
              income: home.isIncome,
              tracking,
              targets: targetsOf(targets, opened.id),
            },
            onEmit: {
              Closed: () => PhoneBudgetMessage.ClosedCategory(),
              Asked: (event) => ask(event.ask),
            },
          }),
    );
  },
});
