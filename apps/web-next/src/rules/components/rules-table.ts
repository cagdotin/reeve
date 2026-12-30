import type { Book } from "@reeve/contract";
import type { RuleActivity, RuleStage } from "@reeve/contract/catalog";
import type { Html } from "effect/ui/html";
import { seriesColor } from "@reeve/ui-next/charts/theme";
import { Checkbox } from "@reeve/ui-next/checkbox";
import { cn } from "@reeve/ui-next/cn";
import { Icon } from "@reeve/ui-next/icon";
import {
  CalendarClock,
  Copy,
  Globe,
  List,
  Pencil,
  Trash2,
  TriangleAlert,
} from "@reeve/ui-next/icons";
import type { MenuEntry, MenuGroup } from "@reeve/ui-next/menu";
import { HelpCard } from "@reeve/ui-next/preview-card";
import { Tooltip } from "@reeve/ui-next/tooltip";
import { scopeSearch } from "#accounts/scope";
import { day, money } from "#books/format";
import { monthInRange } from "#components/insights";
import { RowMenu, SortHeader, TableHeader, TableRow, TableSection } from "#components/table";
import { AppRoute } from "#routes";
import { STAGES } from "../model.ts";
import type { Names } from "../model.ts";
import { barHeights } from "../month-bars.ts";
import { problemsOf } from "../rules.ts";
import type { RuleSort, RuleSortKey } from "../rules.ts";
import { actionClause, conditionClause, ruleSentence } from "../sentence.ts";
import type { Clause } from "../sentence.ts";

const SELECT = "flex w-4 shrink-0";

const RUN = "flex w-8 shrink-0 items-center gap-1 tabular-nums @max-3xl:hidden";

const SENTENCE =
  "grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-3 @max-[52rem]:grid-cols-1 @max-[52rem]:gap-0";

const MARKS = "flex w-9 shrink-0 items-center justify-end gap-1.5";

const TREND = "flex w-20 shrink-0 justify-end @max-[42rem]:hidden";

const COUNT = "flex w-16 shrink-0 items-center justify-end gap-1 tabular-nums";

const LAST = "flex w-22 shrink-0 justify-end tabular-nums @max-[34rem]:hidden";

const OPTIONS = "flex w-6 shrink-0 justify-center";

const QUIET = "text-muted-foreground";

export interface RulesHeaderOptions<M> {
  readonly sort: RuleSort;
  readonly onSort: (key: RuleSortKey) => M;
  readonly allSelected: boolean;
  readonly someSelected: boolean;
  readonly onSelectAll: (selected: boolean) => M;
}

export const RulesHeader = <M>(
  h: Html.H<M>,
  { allSelected, onSelectAll, someSelected, ...shared }: RulesHeaderOptions<M>,
) =>
  TableHeader(h).children(
    h.span.class(SELECT).children(
      Checkbox(h, {
        key: "select-all",
        label: "Select every rule shown",
        checked: allSelected,
        indeterminate: someSelected && !allSelected,
        onToggle: onSelectAll,
      }),
    ),
    h.span
      .class(RUN)
      .children(SortHeader(h, { ...shared, column: "run", label: "Run", title: "Run order" })),
    h.span
      .class(SENTENCE)
      .children(
        h.span.children(
          SortHeader(h, { ...shared, column: "condition", label: "If", title: "Conditions" }),
        ),
        h.span
          .class("@max-[52rem]:hidden")
          .children(
            SortHeader(h, { ...shared, column: "action", label: "Then", title: "What it does" }),
          ),
      ),
    h.span.class(MARKS),
    h.span.class(TREND).children("12 months"),
    h.span.class(COUNT).children(
      SortHeader(h, {
        ...shared,
        end: true,
        column: "matches",
        label: "Matches",
        title: "Matches in the range",
      }),
      HelpCard(h, {
        key: "matches",
        label: "Matches: what this counts",
        title: "Matches",
        body: [
          "The existing transactions a rule's conditions match today. reeve keeps no log of rules running, so this does not say a rule changed them.",
          "A match may predate the rule. A rule that changes what it reads, such as one that renames the payee it looks for, stops matching what it has changed.",
        ],
      }),
    ),
    h.span
      .class(LAST)
      .children(
        SortHeader(h, { ...shared, end: true, column: "last", label: "Last", title: "Last match" }),
      ),
    h.span.class(OPTIONS),
  );

export const StageHeading = <M>(
  h: Html.H<M>,
  { count, stage }: { readonly stage: RuleStage; readonly count: number },
) => {
  const own = STAGES.find(({ value }) => value === stage);

  return TableSection(h)
    .key(`stage-${stage}`)
    .class("gap-2")
    .children(
      h.span.class("font-medium text-foreground").children(own?.label),
      h.span.class("truncate").children(own?.about),
      h.span.class("ms-auto tabular-nums").children(String(count)),
    );
};

const TALLEST = 20;

const MonthBars = <M>(
  h: Html.H<M>,
  counts: readonly number[],
  months: readonly string[],
  since: string | undefined,
) =>
  h.span
    .class("flex h-5 w-18 items-end gap-px")
    .attr("aria-hidden", "true")
    .children(
      barHeights(counts, TALLEST).map((height, index) => {
        const month = months[index] ?? "";
        const count = counts[index] ?? 0;
        const lit = count > 0 && monthInRange(month, since);

        return h.span
          .key(month)
          .class(cn("w-1.25 rounded-[1px]", !lit && "bg-muted-foreground/25"))
          .style({ height: `${height}px`, backgroundColor: lit ? seriesColor(0) : undefined })
          .attr("title", `${month}: ${count}`);
      }),
    );

const ClauseText = <M>(
  h: Html.H<M>,
  {
    clauses,
    joiner,
    prefix,
  }: {
    readonly clauses: readonly Clause[];
    readonly joiner: string;
    readonly prefix: string;
  },
) =>
  h.span.class("truncate text-muted-foreground").children(
    h.span.class("@min-[52rem]:hidden").children(`${prefix} `),
    clauses.map(({ lead, value }, index) =>
      h.span.children(
        index > 0 ? ` ${joiner} ` : null,
        lead,
        value === "" ? null : " ",
        value === ""
          ? null
          : h.span
              .class("text-foreground group-data-[quiet=true]/row:text-muted-foreground")
              .children(value),
      ),
    ),
  );

const orElse = (clauses: readonly Clause[], lead: string): readonly Clause[] =>
  clauses.length === 0 ? [{ lead, value: "" }] : clauses;

export interface RuleRowOptions<M> {
  readonly book: Book;
  readonly rule: RuleActivity;
  readonly scope: string;
  readonly months: readonly string[];
  readonly names: Names;
  readonly since: string | undefined;
  readonly selected: boolean;
  readonly onSelect: M;
  readonly onEdit: M;
  readonly onDuplicate: M;
  readonly onMatches: M;
  readonly onDelete: M;
}

const schedulesHref = (scope: string) => AppRoute.Schedules.href({ search: scopeSearch(scope) });

const menuOf = ({ schedule }: RuleActivity, scope: string): readonly MenuGroup[] => {
  const remove: MenuEntry =
    schedule === null
      ? { value: "delete", label: "Delete…", icon: Trash2, danger: true }
      : {
          value: "delete",
          label: "Delete with its schedule",
          icon: Trash2,
          disabled: true,
          title: "It goes when you delete its schedule",
        };

  return [
    {
      id: "open",
      items: [
        { value: "edit", label: "Edit…", icon: Pencil },
        { value: "matches", label: "View matching transactions", icon: List },
        { value: "duplicate", label: "Duplicate…", icon: Copy },
        ...(schedule === null
          ? []
          : [
              {
                value: "schedules",
                label: "Go to schedules",
                icon: CalendarClock,
                href: schedulesHref(scope),
              },
            ]),
      ],
    },
    { id: "delete", separated: true, items: [remove] },
  ];
};

const Marks = <M>(h: Html.H<M>, { names, rule, scope }: RuleRowOptions<M>) => {
  const problems = problemsOf(rule, names);
  const belongs = `Belongs to the schedule ${rule.schedule?.name ?? "its schedule"}`;

  return h.span.class(MARKS).children(
    scope !== "all" && rule.everyAccount
      ? h.span
          .class("flex text-muted-foreground")
          .attr("title", "Applies to every account")
          .children(
            Icon(h, Globe, "size-3.5").attrs({
              "aria-hidden": undefined,
              "aria-label": "Applies to every account",
              role: "img",
            }),
          )
      : null,
    problems.length === 0
      ? null
      : Tooltip(h, {
          key: `problems-${rule.id}`,
          text: problems,
          class: "max-w-72",
          view: (trigger) =>
            trigger(
              h.button
                .class(
                  "flex cursor-help rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring",
                )
                .attrs({
                  type: "button",
                  "aria-label": `Needs attention: ${problems.join(" ")}`,
                }),
            ).children(Icon(h, TriangleAlert, "size-3.5 text-warning")),
        }),
    rule.schedule === null
      ? null
      : h.a
          .class(
            "flex rounded-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring",
          )
          .attrs({ href: schedulesHref(scope), "aria-label": belongs, title: belongs })
          .children(Icon(h, CalendarClock, "size-3.5")),
  );
};

export const RuleRow = <M>(h: Html.H<M>, options: RuleRowOptions<M>) => {
  const { book, months, names, rule, scope, selected, since } = options;
  const format = (amount: number) => money(book, amount);
  const stage = STAGES.find(({ value }) => value === rule.stage)?.label ?? rule.stage;

  const picks = new Map([
    ["edit", options.onEdit],
    ["matches", options.onMatches],
    ["duplicate", options.onDuplicate],
    ["delete", options.onDelete],
  ]);

  return TableRow(h, {
    key: rule.id,
    class: cn("h-auto min-h-9 @max-[52rem]:py-1", selected && "bg-accent/60"),
    onOpen: options.onEdit,
    children: [
      h.span.class(SELECT).children(
        Checkbox(h, {
          key: `select-${rule.id}`,
          label: `Select rule ${rule.position}`,
          checked: selected,
          onToggle: () => options.onSelect,
        }),
      ),
      h.span
        .class(cn(RUN, "text-xs", QUIET))
        .attr("title", `${stage} stage. Runs number ${rule.position}.`)
        .children(String(rule.position)),
      h.button
        .class(
          cn(
            SENTENCE,
            "cursor-pointer text-left outline-none focus-visible:ring-2 focus-visible:ring-ring",
          ),
        )
        .attrs({ type: "button", title: ruleSentence(rule, names, format) })
        .on("click", options.onEdit)
        .children(
          ClauseText(h, {
            prefix: "If",
            joiner: rule.conditionsOp,
            clauses: orElse(
              rule.conditions.map((each) => conditionClause(each, names, format)),
              "no conditions",
            ),
          }),
          ClauseText(h, {
            prefix: "then",
            joiner: "and",
            clauses: orElse(
              rule.actions.map((each) => actionClause(each, names, format)),
              "nothing",
            ),
          }),
        ),
      Marks(h, options),
      h.span.class(TREND).children(MonthBars(h, rule.months, months, since)),
      h.span
        .class(cn(COUNT, QUIET))
        .attr("title", `${rule.matches} in the range, ${rule.totalMatches} over all time`)
        .children(String(rule.matches)),
      h.span
        .class(cn(LAST, QUIET))
        .children(rule.lastMatch === null ? "Never" : day(book, rule.lastMatch)),
      h.span.class(OPTIONS).children(
        RowMenu(h, {
          key: `menu-${rule.id}`,
          label: `Rule ${rule.position} options`,
          groups: menuOf(rule, scope),
          onPick: (value) => picks.get(value),
        }),
      ),
    ],
  }).attr("data-quiet", rule.matches === 0 ? "true" : "false");
};
