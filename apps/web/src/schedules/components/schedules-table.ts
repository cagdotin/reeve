import type { Book } from "@reeve/contract";
import type { ScheduleActivity, ScheduleStatus } from "@reeve/contract/catalog";
import type { Html } from "effect/ui/html";
import { Button, Pressable } from "@reeve/ui/button";
import { TrendLine } from "@reeve/ui/charts/sparkline";
import { CHROME, seriesColor } from "@reeve/ui/charts/theme";
import { cn } from "@reeve/ui/cn";
import { Icon } from "@reeve/ui/icon";
import type { IconData } from "@reeve/ui/icon";
import { ArrowUpRight, FastForward, SendHorizontal } from "@reeve/ui/icons";
import { day, money } from "#books/format";
import { RowMenu, SortHeader, TableHeader, TableRow, TableSection } from "#components/table";
import { shortDay } from "../days.ts";
import { isRowAction, scheduleMenu } from "../row-actions.ts";
import type { RowAction } from "../row-actions.ts";
import {
  amountLabel,
  amountMeaning,
  canPost,
  displayName,
  isRecurring,
  lastChargeTitle,
  relativeDay,
  standingLabel,
} from "../schedules.ts";
import type { ScheduleSort, ScheduleSortKey } from "../schedules.ts";

const DOT = "flex w-2 shrink-0 justify-center";

const NAME = "min-w-0 flex-1";

const PAYEE = "w-28 shrink-0 truncate @max-3xl:hidden";

const ACCOUNT = "w-24 shrink-0 truncate @max-3xl:hidden";

const REPEATS = "w-44 shrink-0 truncate @max-[62rem]:hidden";

const NEXT = "flex w-32 shrink-0 items-baseline gap-1.5 @max-md:w-auto";

const RECENT = "flex w-14 shrink-0 items-center @max-[62rem]:hidden";

const LAST = "relative flex w-16 shrink-0 justify-end gap-0.5 tabular-nums @max-[62rem]:hidden";

const AMOUNT = "flex w-24 shrink-0 justify-end tabular-nums @max-md:w-24";

const MONTHLY = "flex w-16 shrink-0 justify-end tabular-nums @max-3xl:hidden";

const OPTIONS = "flex w-6 shrink-0 justify-center";

const QUIET = "text-muted-foreground";

const DOTS: Readonly<Record<ScheduleStatus, string>> = {
  missed: "bg-destructive-foreground",
  due: "bg-warning",
  upcoming: "bg-foreground/60",
  scheduled: "bg-muted-foreground/30",
  paid: "bg-success",
  completed: "border border-muted-foreground/50",
};

interface SchedulesHeaderOptions<M> {
  readonly sort: ScheduleSort;
  readonly onSort: (key: ScheduleSortKey) => M;
}

export const SchedulesHeader = <M>(h: Html.H<M>, shared: SchedulesHeaderOptions<M>) =>
  TableHeader(h).children(
    h.span.class(DOT),
    h.span.class(NAME).children(SortHeader(h, { ...shared, column: "name", label: "Name" })),
    h.span.class(PAYEE).children(SortHeader(h, { ...shared, column: "payee", label: "Payee" })),
    h.span
      .class(ACCOUNT)
      .children(SortHeader(h, { ...shared, column: "account", label: "Account" })),
    h.span.class(REPEATS).children("Repeats"),
    h.span
      .class(NEXT)
      .children(SortHeader(h, { ...shared, column: "next", label: "Next", title: "Next date" })),
    h.span
      .class(RECENT)
      .attr("title", "Recent charges, oldest first. The line is what it expects.")
      .children("Recent"),
    h.span.class(LAST).attr("title", "The latest charge").children("Last"),
    h.span.class(AMOUNT).children(
      SortHeader(h, {
        ...shared,
        end: true,
        column: "amount",
        label: "Amount",
        title: "Expected amount",
      }),
    ),
    h.span.class(MONTHLY).children(
      SortHeader(h, {
        ...shared,
        end: true,
        column: "monthly",
        label: "Monthly",
        title: "Cost per month",
      }),
    ),
    h.span.class(OPTIONS),
  );

export const UrgencyHeading = <M>(
  h: Html.H<M>,
  { count, label, sum }: { readonly label: string; readonly count: number; readonly sum: string },
) =>
  TableSection(h)
    .class("gap-3")
    .children(
      h.span
        .class("min-w-0 flex-1 truncate")
        .children(
          h.span.class("font-medium text-foreground").children(label),
          h.span.class("ms-2 tabular-nums").children(String(count)),
        ),
      h.span.class(AMOUNT).children(sum),
      h.span.class(MONTHLY),
      h.span.class(OPTIONS),
    );

interface ScheduleRowOptions<M> {
  readonly book: Book;
  readonly row: ScheduleActivity;
  readonly scope: string;
  readonly today: string;
  readonly onEdit: M;
  readonly onDelete: M;
  readonly onAction: (action: RowAction) => M;
}

const trendColor = ({ charges }: ScheduleActivity) => {
  const mostlyLinked = charges.filter(({ linked }) => linked).length * 2 >= charges.length;
  if (!mostlyLinked) {
    return CHROME.tick;
  }
  return (charges[0]?.amount ?? 0) < 0 ? CHROME.out : seriesColor(0);
};

const Trend = <M>(h: Html.H<M>, book: Book, row: ScheduleActivity) =>
  TrendLine(h, {
    values: row.charges.map(({ amount }) => Math.abs(amount)),
    expected: Math.abs(row.expected),
    color: trendColor(row),
    title: [
      ...row.charges.map(
        ({ amount, date, linked }) =>
          `${day(book, date)}: ${money(book, Math.abs(amount))}${linked ? "" : " (not linked)"}`,
      ),
      `Expected ${amountLabel(row.amount, (amount) => money(book, amount))}`,
    ].join("\n"),
  });

const NextCell = <M>(h: Html.H<M>, { book, row, today }: ScheduleRowOptions<M>) => {
  const { completed, nextDate, status } = row;
  const cell = h.span.class(cn(NEXT, "truncate"));
  if (nextDate === null) {
    return cell;
  }
  return cell
    .attr("title", day(book, nextDate))
    .children(
      h.span.class("tabular-nums").children(shortDay(nextDate)),
      h.span
        .class(
          cn(
            "truncate text-xs text-muted-foreground @max-md:hidden",
            status === "missed" && "text-destructive-foreground",
            status === "due" && "text-warning-foreground",
          ),
        )
        .children(completed || row.unreadable !== undefined ? "" : relativeDay(nextDate, today)),
    );
};

const HoverAction = <M>(
  h: Html.H<M>,
  options: {
    readonly icon: IconData;
    readonly text: string;
    readonly name: string;
    readonly title: string;
    readonly onClick: M;
  },
) =>
  Button(h, { variant: "ghost" })
    .attrs({ "aria-label": `${options.text} ${options.name}`, title: options.title })
    .on("click", options.onClick)
    .children(Icon(h, options.icon), options.text);

const HoverActions = <M>(h: Html.H<M>, { book, onAction, row }: ScheduleRowOptions<M>) => {
  const recurring = isRecurring(row);
  const name = displayName(row);
  const next = row.nextDate === null ? null : day(book, row.nextDate);
  if (row.completed || (!canPost(row) && !recurring)) {
    return null;
  }
  return h.span
    .class(
      "absolute top-1/2 right-0 flex -translate-y-1/2 items-center gap-0.5 rounded-md bg-background px-0.5 opacity-0 group-hover/row:opacity-100 focus-within:opacity-100 max-md:hidden",
    )
    .children(
      canPost(row) && row.status !== "paid"
        ? HoverAction(h, {
            icon: SendHorizontal,
            text: "Post",
            name,
            title: `Add the transaction on ${next}${recurring ? " and move to the next date" : ""}`,
            onClick: onAction("post"),
          })
        : null,
      recurring
        ? HoverAction(h, {
            icon: FastForward,
            text: "Skip",
            name,
            title: `Skip ${next ?? "the next date"}`,
            onClick: onAction("skip"),
          })
        : null,
    );
};

const LastCell = <M>(h: Html.H<M>, options: ScheduleRowOptions<M>) => {
  const { book, row } = options;
  const last = row.charges.at(-1);
  const charged = last === undefined ? "" : money(book, Math.abs(last.amount));
  return h.span
    .class(cn(LAST, QUIET, row.drift !== null && "text-warning-foreground"))
    .attr(
      "title",
      lastChargeTitle(
        row,
        (amount) => money(book, amount),
        (date) => day(book, date),
      ),
    )
    .children(
      row.drift === null ? null : Icon(h, ArrowUpRight, "size-3.5 shrink-0 self-center"),
      row.quiet === null ? charged : "Quiet",
      HoverActions(h, options),
    );
};

export const ScheduleRow = <M>(h: Html.H<M>, options: ScheduleRowOptions<M>) => {
  const { book, onAction, onDelete, onEdit, row, scope } = options;
  const name = displayName(row);
  const status = standingLabel(row);
  return TableRow(h, {
    key: row.id,
    record: `schedule ${row.id}`,
    class: row.completed || row.status === "paid" ? QUIET : undefined,
    onOpen: onEdit,
    children: [
      h.span
        .class(DOT)
        .attrs({ "aria-label": status, title: status })
        .children(
          h.span.class(
            cn(
              "size-1.5 rounded-full",
              row.unreadable === undefined ? DOTS[row.status] : "bg-warning",
            ),
          ),
        ),
      Pressable(h, "name", cn(NAME, "truncate"))
        .attrs({ title: row.notes === null ? name : `${name}\n${row.notes}` })
        .on("click", onEdit)
        .children(name),
      h.span
        .class(cn(PAYEE, QUIET))
        .attr("title", row.payee ?? undefined)
        .children(row.payee),
      h.span
        .class(cn(ACCOUNT, QUIET))
        .attr("title", row.account ?? undefined)
        .children(row.account),
      h.span
        .class(cn(REPEATS, QUIET))
        .attr("title", row.unreadable ?? row.description)
        .children(row.unreadable ?? (isRecurring(row) ? row.description : "Once")),
      NextCell(h, options),
      h.span.class(RECENT).children(Trend(h, book, row)),
      LastCell(h, options),
      h.span
        .class(AMOUNT)
        .attr("title", amountMeaning(row.amount))
        .children(
          h.span
            .class(cn(row.expected > 0 && !row.completed && "text-success-foreground"))
            .children(amountLabel(row.amount, (amount) => money(book, amount))),
        ),
      h.span
        .class(cn(MONTHLY, QUIET))
        .attr(
          "title",
          row.monthly === 0 ? undefined : `${money(book, Math.abs(row.monthly) * 12)} a year`,
        )
        .children(row.monthly === 0 ? "" : money(book, Math.abs(row.monthly))),
      h.span.class(OPTIONS).children(
        RowMenu(h, {
          key: `menu-${row.id}`,
          label: `${name} options`,
          groups: scheduleMenu(row, scope),
          onPick: (value) => {
            if (isRowAction(value)) {
              return onAction(value);
            }
            return new Map([
              ["edit", onEdit],
              ["delete", onDelete],
            ]).get(value);
          },
        }),
      ),
    ],
  });
};
