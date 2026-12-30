import type {
  Book,
  BudgetCategoryMonth,
  BudgetGroupMonth,
  BudgetMonth,
  Category,
  CategoryGroup,
} from "@reeve/contract";
import { BudgetView } from "@reeve/contract";
import { CategoryTargets } from "@reeve/contract/catalog";
import { Schema } from "effect";
import type { View } from "effect/ui";
import { Mount, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { cn } from "@reeve/ui-next/cn";
import { Icon } from "@reeve/ui-next/icon";
import { ChevronRight, Ellipsis } from "@reeve/ui-next/icons";
import { AmountInput } from "#books/components/AmountInput";
import { Money } from "#books/components/Money";
import { OpenBook } from "#books/components/OpenBook";
import { DragHandle, DropLine } from "#categories/components/drag-parts";
import {
  DraggedSchema,
  draggedRows,
  DropSchema,
  nameOf,
  resolveDrop,
  rowNamed,
} from "#categories/drop";
import type { Dragged, Drop, Target } from "#categories/drop";
import { CategoryRequestSchema } from "#categories/request";
import { RowDragFact, TrackRowDrag } from "#categories/services/TrackRowDrag";
import { TargetButton } from "#targets/components/TargetButton";
import { targetsOf } from "#targets/category-targets";
import { BudgetAskEvents, BudgetAskSchema } from "../ask.ts";
import { categoryFigure, groupFigure } from "../figure.ts";
import { FoldingSchema } from "../folding.ts";
import { balanceMenu, categoryMenu } from "../menus.ts";
import { targetMonth } from "../months.ts";
import { shownGroups, treeRows } from "../tree.ts";
import type { TreeRow } from "../tree.ts";
import { BudgetWriteSchema } from "../writes.ts";
import { AskMenu } from "./AskMenu.ts";
import { BalancePill } from "./BalancePill.ts";
import { CategoryCard } from "./cards.ts";
import { GroupCard } from "./GroupCard.ts";
import { MonthSummary } from "./month-summary.ts";

const NAME = "w-64 shrink-0 sticky left-0 z-10 border-r bg-background group-hover/row:bg-row-hover";

const GUTTER = 1.5;

const STEP = 1.5;

const nameInset = (level: number) => GUTTER + STEP + level * STEP;

const dropLineStart = (level: number) => (level === 0 ? 0 : nameInset(level));

const rem = (length: number) => `${length}rem`;

interface Column {
  readonly month: BudgetMonth;
  readonly categories: ReadonlyMap<string, BudgetCategoryMonth>;
  readonly groups: ReadonlyMap<string, BudgetGroupMonth>;
}

const columnsOf = (months: readonly BudgetMonth[]): readonly Column[] =>
  months.map((month) => ({
    month,
    categories: new Map(month.categories.map((each) => [each.id, each])),
    groups: new Map(month.groups.map((each) => [each.id, each])),
  }));

const BudgetGridMessage = UiSchema.TaggedEnum({
  Asked: { ask: BudgetAskSchema },
  ChangedDrag: { fact: RowDragFact },
});

type Message = typeof BudgetGridMessage.Type;

const ask = (asked: typeof BudgetAskSchema.Type) => BudgetGridMessage.Asked({ ask: asked });

const BudgetGridDefinition = Html.component({
  name: "BudgetGrid",
  props: Schema.Struct({
    view: BudgetView,
    targets: Schema.Array(CategoryTargets),
    showHidden: Schema.Boolean,
    folding: FoldingSchema,
  }),
  model: Schema.Struct({
    dragged: Schema.NullOr(DraggedSchema),
    drop: Schema.NullOr(DropSchema),
    announced: Schema.String,
  }),
  message: BudgetGridMessage,
  events: BudgetAskEvents,
  reads: { book: OpenBook },
  restore: false,
});

interface Grid {
  readonly book: Book;
  readonly columns: readonly Column[];
  readonly months: readonly string[];
  readonly tracking: boolean;
  readonly targets: readonly CategoryTargets[];
  readonly dragging: ReadonlySet<string>;
  readonly drop: Drop | null;
  readonly describedBy: string;
}

interface Section extends Grid {
  readonly group: CategoryGroup;
  readonly rows: readonly TreeRow[];
  readonly collapsed: boolean;
}

interface Row extends Section {
  readonly row: TreeRow;
}

type H = Html.H<Message>;

const chevron = (h: H, label: string, collapsed: boolean, onToggle: Message) =>
  h.button
    .class(
      "flex size-5 shrink-0 cursor-pointer items-center justify-center rounded text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring",
    )
    .attrs({
      type: "button",
      "aria-label": collapsed ? `Expand ${label}` : `Collapse ${label}`,
      "aria-expanded": collapsed ? "false" : "true",
    })
    .on("click", onToggle)
    .children(
      Icon(h, ChevronRight, cn("size-3.5 transition-transform", !collapsed && "rotate-90")),
    );

const recordsButton = <C extends View.Children<Message>>(
  h: H,
  {
    children,
    class: className,
    onOpen,
  }: {
    readonly class?: string;
    readonly onOpen: Message;
    readonly children: C;
  },
) =>
  h.button
    .class(cn("block w-full min-w-0 cursor-pointer text-right hover:underline", className))
    .attrs({ type: "button", tabindex: "-1" })
    .on("click", onOpen)
    .children(...children);

const total = (h: H, book: Book, amount: number, balance = false) =>
  Money(h, book, {
    amount,
    tone: balance ? "balance" : "none",
    class: "px-1.5 text-right text-[13px] font-medium",
  });

const withTotal = <R>(h: H, book: Book, amount: number | null, figure: View.Content<Message, R>) =>
  amount === null
    ? figure
    : h.div.class("flex min-w-0 flex-col items-stretch").children(
        figure,
        Money(h, book, {
          amount,
          tone: "none",
          class: "px-1.5 text-right text-[11px] leading-4 text-muted-foreground",
        }),
      );

const dropMark = (h: H, { drop }: Grid, row: string, start: (level: number) => number = () => 0) =>
  drop?.mark.row === row ? DropLine(h, drop.mark, rem(start(drop.mark.level))) : null;

const groupName = (h: H, section: Section, movable: boolean) => {
  const { collapsed, describedBy, group, months } = section;

  return h.div
    .class(cn(NAME, "flex h-9 items-center gap-1 pe-1"))
    .style({ paddingInlineStart: rem(GUTTER) })
    .children(
      DragHandle(h, { name: group.name, describedBy, movable }),
      chevron(h, group.name, collapsed, ask(BudgetAskSchema.FoldGroup({ group: group.id }))),
      h.span
        .class(cn("min-w-0 truncate text-[13px] font-medium", group.hidden && "opacity-60"))
        .attr("title", group.name)
        .children(group.name),
      h.span.class("flex-1"),
      GroupCard(h, {
        key: `${movable ? "group" : "lifted"}:${group.id}`,
        props: { group, months },
        onEmit: { Asked: (event) => ask(event.ask) },
      }),
    );
};

const categoryName = (h: H, options: Row, movable: boolean) => {
  const { book, describedBy, group, months, row, targets, tracking } = options;
  const { category, collapsed, hasChildren, level } = row;
  const canTarget = !group.isIncome || tracking;
  const own = targetsOf(targets, category.id);
  const month = targetMonth(months);
  const place = `${movable ? "row" : "lifted"}:${category.id}`;

  return h.div
    .class(cn(NAME, "flex items-center gap-1 pe-1", hasChildren ? "h-12" : "h-9"))
    .style({ paddingInlineStart: rem(nameInset(level) - (hasChildren ? STEP : 0)) })
    .children(
      DragHandle(h, { name: category.name, describedBy, movable }),
      hasChildren
        ? chevron(
            h,
            category.name,
            collapsed,
            ask(BudgetAskSchema.FoldRow({ category: category.id })),
          )
        : null,
      h.span
        .class("flex min-w-0 flex-col leading-tight")
        .children(
          h.span.class("truncate text-[13px]").attr("title", category.name).children(category.name),
          hasChildren
            ? h.span
                .class("truncate text-[11px] text-muted-foreground")
                .children("incl. subcategories")
            : null,
        ),
      h.span.class("flex-1"),
      canTarget && own !== null
        ? TargetButton(h, {
            key: `${place}:targets`,
            name: category.name,
            targets: own,
            onOpen: ask(BudgetAskSchema.Targets({ request: { category, month } })),
          })
        : null,
      CategoryCard(h, {
        key: `${place}:card`,
        category,
        group,
        level,
        maxDepth: book.settings.categoryDepth,
        months,
        month,
        canTarget,
        targeted: own !== null,
        onAsk: ask,
      }),
    );
};

const monthCell = (h: H, month: string, columnsClass: string) =>
  h.div.key(month).class(cn("grid flex-1 items-center gap-1 border-l px-1", columnsClass));

const openRecords = (figure: Parameters<typeof BudgetAskSchema.Records>[0]["figure"]) =>
  ask(BudgetAskSchema.Records({ figure }));

const receivedSpan = (tracking: boolean) => (tracking ? "col-span-2" : "col-span-3");

const groupCell = (h: H, section: Section, { groups, month }: Column) => {
  const { book, group, tracking } = section;
  const { isIncome } = group;
  const sum = groups.get(group.id);

  return monthCell(h, month.month, "grid-cols-3").children(
    isIncome && !tracking ? null : total(h, book, sum?.budgeted ?? 0),
    recordsButton(h, {
      class: isIncome ? receivedSpan(tracking) : "",
      onOpen: openRecords(groupFigure(group, month.month)),
      children: [
        Money(h, book, {
          amount: sum?.spent ?? 0,
          tone: "none",
          label: `${group.name} ${isIncome ? "received" : "spent"} in ${month.month}`,
          class: "px-1.5 text-right text-[13px] font-medium",
        }),
      ],
    }),
    isIncome ? null : total(h, book, sum?.balance ?? 0, true),
  );
};

const groupRow = (h: H, section: Section) => {
  const { columns, group } = section;
  const name = `group:${group.id}`;

  return h.div
    .key(name)
    .class("group/row relative flex border-b hover:bg-row-hover")
    .attr("data-drag-row", name)
    .children(
      groupName(h, section, true),
      columns.map((column) => groupCell(h, section, column)),
      dropMark(h, section, name),
    );
};

const budgetedCell = (h: H, month: string, category: Category, amount: number) =>
  h.div.class("group/cell relative").children(
    AmountInput(h, {
      key: `${category.id}:${month}`,
      props: {
        label: `${category.name} budgeted in ${month}`,
        value: amount,
        zeroAsBlank: true,
      },
      onEmit: {
        Committed: (event) =>
          ask(
            BudgetAskSchema.Write({
              write: BudgetWriteSchema.SetAmount({
                month,
                category: category.id,
                amount: event.amount,
              }),
            }),
          ),
      },
    }),
    AskMenu(h, {
      key: `actions:${category.id}:${month}`,
      align: "start",
      groups: categoryMenu(month, category),
      onAsk: ask,
      trigger: (trigger) =>
        trigger({
          element: h.button
            .class(
              "absolute inset-y-0 left-0 flex w-5 cursor-pointer items-center justify-center rounded-md text-muted-foreground opacity-0 outline-none group-hover/cell:opacity-100 hover:bg-accent focus-visible:opacity-100 data-popup-open:opacity-100",
            )
            .attrs({
              type: "button",
              "aria-label": `${category.name} budget actions for ${month}`,
            })
            .children(Icon(h, Ellipsis, "size-3.5")),
        }),
    }),
  );

interface CellFacts {
  readonly book: Book;
  readonly group: CategoryGroup;
  readonly category: Category;
  readonly hasChildren: boolean;
  readonly month: string;
  readonly cell: BudgetCategoryMonth;
  readonly tracking: boolean;
}

const balanceCell = (h: H, { book, category, cell, month, tracking }: CellFacts) =>
  AskMenu(h, {
    key: `balance:${category.id}:${month}`,
    align: "end",
    groups: balanceMenu({ month, category, cell }, tracking),
    onAsk: ask,
    trigger: (trigger) =>
      trigger({
        element: h.button
          .class(
            "flex h-7 w-full cursor-pointer items-center justify-end rounded-md px-1.5 outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring",
          )
          .attrs({ type: "button", "aria-label": `${category.name} balance` })
          .children(BalancePill(h, book, cell)),
      }),
  });

const spentCell = (h: H, facts: CellFacts) => {
  const { book, category, cell, group, hasChildren, month, tracking } = facts;
  const income = group.isIncome;

  return recordsButton(h, {
    class: income && tracking ? "col-span-2" : "",
    onOpen: openRecords(categoryFigure(group, category, month)),
    children: [
      withTotal(
        h,
        book,
        hasChildren ? cell.total.spent : null,
        Money(h, book, {
          amount: cell.spent,
          tone: "none",
          label: `${category.name} ${income ? "received" : "spent"} in ${month}`,
          class: cn("px-1.5 text-right text-[13px]", !income && "text-muted-foreground"),
        }),
      ),
    ],
  });
};

const categoryCell = (
  h: H,
  cell: BudgetCategoryMonth,
  month: string,
  category: Category,
  group: CategoryGroup,
  hasChildren: boolean,
  tracking: boolean,
  book: Book,
) => {
  const facts: CellFacts = { book, group, category, hasChildren, month, cell, tracking };
  const { isIncome } = group;
  const withoutBudget = isIncome && !tracking;

  return monthCell(h, month, withoutBudget ? "grid-cols-1" : "grid-cols-3").children(
    withoutBudget
      ? null
      : withTotal(
          h,
          book,
          hasChildren ? cell.total.budgeted : null,
          budgetedCell(h, month, category, cell.budgeted),
        ),
    spentCell(h, facts),
    isIncome
      ? null
      : withTotal(h, book, hasChildren ? cell.total.balance : null, balanceCell(h, facts)),
  );
};

const categoryRow = (h: H, options: Row) => {
  const { book, columns, dragging, group, row, tracking } = options;
  const { category, hasChildren } = row;
  const name = `category:${category.id}`;

  return h.div
    .key(name)
    .class(
      cn(
        "group/row relative flex border-b hover:bg-row-hover",
        category.hidden && "opacity-60",
        dragging.has(category.id) && "opacity-40",
      ),
    )
    .attr("data-drag-row", name)
    .children(
      categoryName(h, options, true),
      columns.map(({ categories, month }) => {
        const cell = categories.get(category.id);

        return cell === undefined
          ? monthCell(h, month.month, "")
          : h.lazy(categoryCell, cell, month.month, category, group, hasChildren, tracking, book);
      }),
      dropMark(h, options, name, dropLineStart),
    );
};

const incomeHeader = (h: H, { columns, tracking }: Grid) =>
  h.div
    .key("income-header")
    .class("flex border-y text-xs text-muted-foreground")
    .children(
      h.div.class(cn(NAME, "ps-6 pe-3 py-1.5")).children("Income"),
      columns.map(({ month }) =>
        h.div
          .key(month.month)
          .class(
            cn(
              "grid min-w-72 flex-1 gap-1 border-l px-1 py-1.5 text-right",
              tracking ? "grid-cols-3" : "grid-cols-1",
            ),
          )
          .children(
            tracking ? h.span.class("px-1.5").children("Budgeted") : null,
            h.span.class(cn("px-1.5", tracking && "col-span-2")).children("Received"),
          ),
      ),
    );

const groupSection = (h: H, section: Section) => {
  const { collapsed, dragging, group, rows } = section;

  return h.div
    .key(group.id)
    .class(
      cn(
        "relative [&>div>div:not(:first-child)]:min-w-72",
        dragging.has(group.id) && "opacity-40",
        group.isIncome && "mt-6",
      ),
    )
    .children(
      group.isIncome ? incomeHeader(h, section) : null,
      groupRow(h, section),
      collapsed ? null : rows.map((row) => categoryRow(h, { ...section, row })),
      dropMark(h, section, `section:${group.id}`),
    );
};

const gridHeader = (h: H, { book, columns }: Grid) =>
  h.div.class("sticky top-(--sticky-top) z-20 bg-background").children(
    h.div.class("flex border-b").children(
      h.div.class(NAME),
      columns.map(({ month }) =>
        h.div
          .key(month.month)
          .class("min-w-72 flex-1 border-l p-2")
          .children(MonthSummary(h, { book, month, onAsk: ask })),
      ),
    ),
    h.div.class("flex border-b bg-background text-xs text-muted-foreground").children(
      h.div.class(cn(NAME, "ps-6 pe-2 py-1.5")).children("Category"),
      columns.map(({ month }) =>
        h.div
          .key(month.month)
          .class("grid min-w-72 flex-1 grid-cols-3 gap-1 border-l px-1 py-1.5 text-right")
          .children(
            ["Budgeted", "Spent", "Balance"].map((label) =>
              h.span.key(label).class("px-1.5").children(label),
            ),
          ),
      ),
    ),
  );

const NOWHERE = { dragged: null, drop: null };

export const BudgetGrid = BudgetGridDefinition.make({
  init: () => ({ ...NOWHERE, announced: "" }),
  update: {
    Asked: ($, { ask: asked }) => $.emit(BudgetAskEvents.Asked({ ask: asked })),
    ChangedDrag: ($, { fact }) => {
      const { folding, view } = $.props;
      const { dragged, drop } = $.model;
      const { groups } = view;
      const name = dragged === null ? "" : nameOf(groups, dragged);

      const targetAt = (over: Dragged): Target | null => {
        const group = groups.find(({ categories, id }) =>
          over.kind === "group" ? id === over.id : categories.some((each) => each.id === over.id),
        );

        if (group === undefined) {
          return null;
        }

        return over.kind === "group"
          ? { kind: "group", id: over.id }
          : {
              kind: "category",
              id: over.id,
              groupId: group.id,
              expanded:
                group.categories.some(({ parentId }) => parentId === over.id) &&
                !folding.rows.includes(over.id),
            };
      };

      return RowDragFact.match(fact, {
        LiftedRow: ({ row }) => {
          const lifted = rowNamed(row);

          return lifted === null
            ? $.model
            : $.set({
                dragged: lifted,
                drop: null,
                announced: `Picked up ${nameOf(groups, lifted)}.`,
              });
        },
        HoveredRow: ({ fraction, row }) => {
          const over = row === null ? null : rowNamed(row);
          const target = over === null ? null : targetAt(over);

          return $.evolve({
            drop:
              dragged === null || target === null
                ? null
                : resolveDrop(
                    groups,
                    dragged,
                    target,
                    fraction,
                    $.reads.book.settings.categoryDepth,
                  ),
            announced: over === null ? "Not over a row." : `Over ${nameOf(groups, over)}.`,
          });
        },
        DroppedRow: () => {
          if (drop === null) {
            return $.set({ ...NOWHERE, announced: `${name} stays where it was.` });
          }

          const write =
            drop.kind === "group"
              ? BudgetWriteSchema.PlaceGroup({ group: drop.id, before: drop.before })
              : BudgetWriteSchema.PlaceCategory({
                  category: drop.id,
                  groupId: drop.groupId,
                  parent: drop.parent,
                  before: drop.before,
                });

          return $.set({ ...NOWHERE, announced: `Moved ${name}.` }).emit(
            BudgetAskEvents.Asked({ ask: BudgetAskSchema.Write({ write }) }),
          );
        },
        ReturnedRow: () => $.set({ ...NOWHERE, announced: `Cancelled moving ${name}.` }),
      });
    },
  },
  view: (h, model) => {
    const { folding, showHidden, targets, view } = h.props;
    const { book } = h.reads;
    const groups = shownGroups(view.groups, showHidden);

    const grid: Grid = {
      book,
      targets,
      columns: columnsOf(view.months),
      months: view.months.map(({ month }) => month),
      tracking: view.budgetType === "tracking",
      dragging: draggedRows(view.groups, model.dragged),
      drop: model.drop,
      describedBy: h.id("moving"),
    };

    const sectionOf = (group: CategoryGroup): Section => ({
      ...grid,
      group,
      rows: treeRows(group, showHidden, folding.rows),
      collapsed: folding.groups.includes(group.id),
    });

    const lifted = ({ id, kind }: Dragged) => {
      const group = groups.find((each) =>
        kind === "group" ? each.id === id : each.categories.some((category) => category.id === id),
      );

      if (group === undefined) {
        return null;
      }

      const section = sectionOf(group);

      if (kind === "group") {
        return groupName(h, section, false);
      }

      const row = section.rows.find(({ category }) => category.id === id);

      return row === undefined ? null : categoryName(h, { ...section, row }, false);
    };

    return h.div.class("min-w-fit text-sm [&_div.border-l:nth-child(2)]:border-l-0").children(
      gridHeader(h, grid),
      h.div
        .key("rows")
        .onMount(TrackRowDrag().pipe(Mount.map((fact) => BudgetGridMessage.ChangedDrag({ fact }))))
        .children(
          groups
            .toSorted((a, b) => Number(a.isIncome) - Number(b.isIncome))
            .map((group) => groupSection(h, sectionOf(group))),
          model.dragged === null
            ? null
            : h.div
                .key("drag-label")
                .class(
                  "fixed top-0 left-0 z-15 w-fit translate-x-(--drag-x) translate-y-(--drag-y) cursor-grabbing opacity-85 after:pointer-events-none after:absolute after:inset-0 after:z-20 after:border after:border-muted-foreground",
                )
                .attr("data-slot", "drag-label")
                .children(h.div.attr("inert", "").children(lifted(model.dragged))),
        ),
      h.div
        .key("moving")
        .id(grid.describedBy)
        .class("hidden")
        .children(
          "Press space or enter to pick up. Use the arrow keys to move: the top of a row places it before, the middle nests it inside, the bottom places it after. Press space or enter to drop, escape to cancel.",
        ),
      h.div
        .key("announced")
        .class("sr-only")
        .attrs({ role: "status", "aria-live": "assertive", "aria-atomic": "true" })
        .children(model.announced),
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
    );
  },
});
