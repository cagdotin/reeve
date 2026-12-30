import type { Book, PayeeActivity } from "@reeve/contract";
import type { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { Checkbox } from "@reeve/ui-next/checkbox";
import { cn } from "@reeve/ui-next/cn";
import { Icon } from "@reeve/ui-next/icon";
import {
  CalendarClock,
  List,
  Merge,
  Pencil,
  Star,
  Trash2,
  WandSparkles,
} from "@reeve/ui-next/icons";
import type { MenuGroup } from "@reeve/ui-next/menu";
import { HelpCard } from "@reeve/ui-next/preview-card";
import { Switch } from "@reeve/ui-next/switch";
import { scopeSearch } from "#accounts/scope";
import { day, money } from "#books/format";
import { RowMenu, SortHeader, TableHeader, TableRow } from "#components/table";
import { AppRoute } from "#routes";
import { categorySummary } from "../payees.ts";
import type { PayeeSort, PayeeSortKey } from "../payees.ts";

const SELECT = "flex w-4 shrink-0";

const STAR = "w-6 shrink-0 @max-3xl:hidden";

const NAME = "w-1/4 shrink-0 @max-[56rem]:w-auto @max-[56rem]:min-w-0 @max-[56rem]:flex-1";

const DESCRIPTION = "min-w-0 flex-1 truncate @max-[56rem]:hidden";

const CATEGORY = "w-32 shrink-0 truncate @max-3xl:hidden";

const RULES = "flex w-12 shrink-0 items-center justify-center gap-1 tabular-nums @max-3xl:hidden";

const COUNT = "flex w-12 shrink-0 justify-end tabular-nums";

const SPENT = "flex w-20 shrink-0 justify-end tabular-nums @max-3xl:hidden";

const LAST = "flex w-22 shrink-0 justify-end tabular-nums";

const LEARN = "flex w-14 shrink-0 justify-center @max-3xl:hidden";

const OPTIONS = "flex w-6 shrink-0 justify-center";

const QUIET = "text-muted-foreground";

export interface PayeesHeaderOptions<M> {
  readonly sort: PayeeSort;
  readonly onSort: (key: PayeeSortKey) => M;
}

export const PayeesHeader = <M>(h: Html.H<M>, shared: PayeesHeaderOptions<M>) =>
  TableHeader(h).children(
    h.span.class(SELECT),
    h.span.class(STAR),
    h.span.class(NAME).children(SortHeader(h, { ...shared, column: "name", label: "Payee" })),
    h.span.class(DESCRIPTION).children("Description"),
    h.span
      .class(CATEGORY)
      .children(SortHeader(h, { ...shared, column: "category", label: "Category" })),
    h.span.class(RULES).children(SortHeader(h, { ...shared, column: "rules", label: "Rules" })),
    h.span.class(COUNT).children(
      SortHeader(h, {
        ...shared,
        end: true,
        column: "transactions",
        label: "Txns",
        title: "Transactions in the range",
      }),
    ),
    h.span.class(SPENT).children(
      SortHeader(h, {
        ...shared,
        end: true,
        column: "spent",
        label: "Spent",
        title: "Spent in the range",
      }),
    ),
    h.span.class(LAST).children(
      SortHeader(h, {
        ...shared,
        end: true,
        column: "last",
        label: "Last",
        title: "Last transaction",
      }),
    ),
    h.span.class(LEARN).children(
      HelpCard(h, {
        key: "learn",
        label: "Learn categories: what this does",
        title: "Learn categories",
        body: [
          "When you categorize a transaction, reeve looks at this payee's last 5 from about the past six months. If 3 or more share a category, it makes or updates the rule “payee is this → set that category”. Past transactions stay as they are.",
          "Off, reeve stops updating the rule. A rule it already has stays and keeps applying.",
        ],
        children: ["Learn"],
      }),
    ),
    h.span.class(OPTIONS),
  );

export interface PayeeRowOptions<M> {
  readonly book: Book;
  readonly payee: PayeeActivity;
  readonly scope: string;
  readonly selected: boolean;
  readonly onSelect: M;
  readonly onEdit: M;
  readonly onMerge: M;
  readonly onDelete: M;
  readonly onFavorite: M;
  readonly onLearn: (learn: boolean) => M;
}

const rulesHref = (payee: PayeeActivity, scope: string) =>
  AppRoute.Rules.href({ search: { payee: [payee.id], ...scopeSearch(scope) } });

const menuOf = (payee: PayeeActivity, scope: string): readonly MenuGroup[] => [
  {
    id: "open",
    items: [
      { value: "edit", label: "Edit…", icon: Pencil },
      {
        value: "transactions",
        label: "View transactions",
        icon: List,
        href: AppRoute.Register.href({
          params: { account: scope },
          search: { payees: [payee.id] },
        }),
      },
      ...(payee.ruleCount === 0
        ? []
        : [
            {
              value: "rules",
              label: "View rules",
              icon: WandSparkles,
              href: rulesHref(payee, scope),
            },
          ]),
      { value: "merge", label: "Merge into…", icon: Merge },
    ],
  },
  {
    id: "delete",
    separated: true,
    items: [{ value: "delete", label: "Delete…", icon: Trash2, danger: true }],
  },
];

export const PayeeRow = <M>(h: Html.H<M>, options: PayeeRowOptions<M>) => {
  const { book, payee, scope, selected } = options;
  const summary = categorySummary(payee.categories);

  const picks = new Map([
    ["edit", options.onEdit],
    ["merge", options.onMerge],
    ["delete", options.onDelete],
  ]);

  return TableRow(h, {
    key: payee.id,
    class: selected ? "bg-accent/60" : undefined,
    onOpen: options.onEdit,
    children: [
      h.span.class(SELECT).children(
        Checkbox(h, {
          key: `select-${payee.id}`,
          label: `Select ${payee.name}`,
          checked: selected,
          onToggle: () => options.onSelect,
        }),
      ),
      h.span.class(STAR).children(
        Button(h, { size: "icon-xs", variant: "ghost", class: "flex" })
          .attr("aria-label", `${payee.favorite ? "Unfavorite" : "Favorite"} ${payee.name}`)
          .on("click", options.onFavorite)
          .children(
            Icon(
              h,
              Star,
              cn(
                "size-3.5 opacity-100",
                payee.favorite ? "fill-warning text-warning" : "text-muted-foreground/50",
              ),
            ),
          ),
      ),
      h.button
        .class(cn(NAME, "cursor-pointer truncate text-left hover:underline"))
        .attrs({ type: "button", title: payee.name })
        .on("click", options.onEdit)
        .children(payee.name),
      h.span
        .class(cn(DESCRIPTION, QUIET))
        .attr("title", payee.description ?? undefined)
        .children(payee.description ?? ""),
      h.span
        .class(cn(CATEGORY, summary?.mixed === true && QUIET))
        .attr(
          "title",
          payee.categories.map(({ name, transactions }) => `${name}: ${transactions}`).join("\n"),
        )
        .children(
          summary?.label ?? "",
          summary === null || summary.others === 0
            ? null
            : h.span.class("ms-1 text-xs text-muted-foreground").children(`+${summary.others}`),
        ),
      h.span.class(cn(RULES, QUIET)).children(
        payee.ruleCount === 0
          ? null
          : h.a
              .class(
                "rounded-sm outline-none hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring",
              )
              .attrs({ href: rulesHref(payee, scope), "aria-label": `${payee.name} rules` })
              .children(String(payee.ruleCount)),
        payee.scheduled
          ? h.span
              .attrs({ title: "On a schedule", "aria-label": "On a schedule" })
              .children(Icon(h, CalendarClock, "size-3.5"))
          : null,
      ),
      h.span
        .class(cn(COUNT, QUIET))
        .children(payee.rangeTransactions === 0 ? "" : String(payee.rangeTransactions)),
      h.span
        .class(cn(SPENT, QUIET))
        .children(payee.rangeSpent === 0 ? "" : money(book, payee.rangeSpent)),
      h.span
        .class(cn(LAST, QUIET))
        .children(payee.lastTransaction === null ? "" : day(book, payee.lastTransaction)),
      h.span.class(LEARN).children(
        Switch(h, {
          label: `Learn categories for ${payee.name}`,
          checked: payee.learnCategories,
          onToggle: options.onLearn,
        }),
      ),
      h.span.class(OPTIONS).children(
        RowMenu(h, {
          key: `menu-${payee.id}`,
          label: `${payee.name} options`,
          groups: menuOf(payee, scope),
          onPick: (value) => picks.get(value),
        }),
      ),
    ],
  });
};
