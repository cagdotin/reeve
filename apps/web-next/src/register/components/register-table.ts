import type { Book, RegisterRow } from "@reeve/contract";
import { FEATURES } from "@reeve/contract/features";
import type { Html } from "effect/ui/html";
import { Checkbox } from "@reeve/ui-next/checkbox";
import { cn } from "@reeve/ui-next/cn";
import { Icon } from "@reeve/ui-next/icon";
import { Check, Circle, Lock } from "@reeve/ui-next/icons";
import { HelpCard } from "@reeve/ui-next/preview-card";
import { Tooltip } from "@reeve/ui-next/tooltip";
import { day, money } from "#books/format";
import { Money } from "#books/components/Money";
import { monthLabel } from "#components/months";
import { TableHeader, TableRow } from "#components/table";
import { otherSide } from "#figures/records";
import type { RowGroup } from "../lines.ts";
import { ReceiptMark, ReceiptMenu } from "./receipt-cells.ts";
import type { RowReceipts } from "./receipt-cells.ts";

const COLUMN = {
  date: "w-22 shrink-0",
  account: "w-28 shrink-0 @max-5xl:hidden",
  payee: "w-56 min-w-0 shrink @max-5xl:flex-1",
  notes: "min-w-0 flex-1 @max-5xl:hidden",
  category: "w-44 min-w-0 shrink-0 @max-xl:hidden",
  payment: "w-22 shrink-0 text-right @max-3xl:hidden",
  deposit: "w-22 shrink-0 text-right @max-3xl:hidden",
  amount: "hidden w-22 shrink-0 text-right @max-3xl:block",
  balance: "w-26 shrink-0 text-right @max-2xl:hidden",
  cleared: "w-6 shrink-0",
  receipt: "w-5 shrink-0 @max-xl:hidden",
  menu: "w-6 shrink-0",
};

const HELP = {
  payment: {
    label: "Payment",
    body: ["Money that left this account: spending, or a transfer out."],
  },
  deposit: {
    label: "Deposit",
    body: ["Money that came into this account: income, a refund, or a transfer in."],
  },
  amount: {
    label: "Amount",
    body: ["What the transaction moved in this account. Negative left it, positive came in."],
  },
  balance: {
    label: "Balance",
    body: [
      "The account's balance after this transaction, oldest first.",
      "It shows while the table lists one account in date order, with no filter.",
    ],
  },
  cleared: {
    label: "Cleared",
    body: [
      "A tick: the bank shows this transaction. A ring: it does not yet. Click to switch.",
      "A lock: reconciled, checked against a statement, so it can no longer change by a click.",
    ],
  },
};

const columnHelp = <M>(h: Html.H<M>, column: keyof typeof HELP) => {
  const { body, label } = HELP[column];

  return HelpCard(h, {
    key: column,
    label: `About ${label}`,
    title: label,
    body,
    hintIcon: false,
    class: "underline decoration-dotted decoration-muted-foreground/40 underline-offset-4",
    cardClass: "w-64 gap-1.5",
    children: [column === "cleared" ? Icon(h, Check, "size-3.5") : label],
  });
};

export interface ShownColumns {
  readonly severalAccounts: boolean;
  readonly showBalance: boolean;
}

export interface RegisterHeaderOptions<M> extends ShownColumns {
  readonly allSelected: boolean;
  readonly onSelectAll: (selected: boolean) => M;
}

export const RegisterHeader = <M>(h: Html.H<M>, options: RegisterHeaderOptions<M>) =>
  TableHeader(h).children(
    Checkbox(h, {
      key: "select-all",
      label: "Select all",
      checked: options.allSelected,
      onToggle: options.onSelectAll,
    }),
    h.span.class(COLUMN.date).children("Date"),
    options.severalAccounts ? h.span.class(COLUMN.account).children("Account") : null,
    h.span.class(COLUMN.payee).children("Payee"),
    h.span.class(COLUMN.notes).children("Notes"),
    h.span.class(COLUMN.category).children("Category"),
    h.span.class(COLUMN.payment).children(columnHelp(h, "payment")),
    h.span.class(COLUMN.deposit).children(columnHelp(h, "deposit")),
    h.span.class(COLUMN.amount).children(columnHelp(h, "amount")),
    options.showBalance ? h.span.class(COLUMN.balance).children(columnHelp(h, "balance")) : null,
    h.span.class(cn(COLUMN.cleared, "flex justify-center")).children(columnHelp(h, "cleared")),
    FEATURES.purchases ? h.span.class(COLUMN.receipt) : null,
    FEATURES.purchases ? h.span.class(COLUMN.menu) : null,
  );

export interface MonthRowOptions<M> {
  readonly group: RowGroup;
  readonly selected: number;
  readonly selecting: boolean;
  readonly onSelect: M;
  readonly onShow: M;
}

export const MonthRow = <M>(h: Html.H<M>, options: MonthRowOptions<M>) => {
  const { group, selected } = options;
  const label = monthLabel(group.name);

  return h.div
    .key(group.name)
    .class(
      "group/month flex h-8 items-end gap-2 border-b px-3 pb-1.5 text-xs text-muted-foreground",
    )
    .children(
      Checkbox(h, {
        key: "select-month",
        label: `Select ${label}`,
        checked: selected > 0 && selected === group.rows.length,
        indeterminate: selected > 0 && selected < group.rows.length,
        onToggle: () => options.onSelect,
        class: cn(
          !options.selecting && "opacity-0 group-hover/month:opacity-100 focus-visible:opacity-100",
        ),
      }),
      h.button
        .class(
          "cursor-pointer rounded-sm outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring",
        )
        .attrs({ type: "button", title: `Show only ${label}` })
        .on("click", options.onShow)
        .children(label),
    );
};

const STATES = {
  reconciled: {
    label: "Reconciled",
    tip: "Reconciled: checked against a statement",
    icon: Lock,
    look: "size-3.5",
  },
  cleared: {
    label: "Cleared",
    tip: "Cleared: the bank shows it. Click to unclear",
    icon: Check,
    look: "size-3.5",
  },
  uncleared: {
    label: "Not cleared",
    tip: "Not cleared yet. Click when the bank shows it",
    icon: Circle,
    look: "size-3.5 text-muted-foreground/40",
  },
};

const clearedButton = <M>(h: Html.H<M>, row: RegisterRow, onToggle: M) => {
  const unlocked = row.cleared ? STATES.cleared : STATES.uncleared;
  const { icon, label, look, tip } = row.reconciled ? STATES.reconciled : unlocked;

  return Tooltip(h, {
    key: "cleared",
    text: tip,
    view: (trigger) =>
      trigger(
        h.button
          .class(
            cn(
              COLUMN.cleared,
              "flex size-6 items-center justify-center rounded-md text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring",
              row.reconciled
                ? "cursor-default"
                : "cursor-pointer hover:bg-accent hover:text-foreground",
            ),
          )
          .attrs({
            type: "button",
            "aria-label": label,
            "aria-disabled": row.reconciled ? "true" : undefined,
          })
          .on("click", () => (row.reconciled ? undefined : onToggle))
          .children(Icon(h, icon, look)),
      ),
  });
};

export interface RegisterRowOptions<M> extends ShownColumns {
  readonly book: Book;
  readonly row: RegisterRow;
  readonly selected: boolean;
  readonly selecting: boolean;
  readonly open: boolean;
  readonly receipts: RowReceipts | undefined;
  readonly onSelect: M;
  readonly onEdit: M;
  readonly onToggleCleared: M;
  readonly onOpenAccount: M;
  readonly onAttach: M;
}

const splitWords = (book: Book, { splits }: RegisterRow) =>
  splits.length === 0
    ? undefined
    : splits.map(({ amount, name }) => `${name}: ${money(book, amount)}`).join("\n");

export const RegisterRowView = <M>(h: Html.H<M>, options: RegisterRowOptions<M>) => {
  const { book, onEdit, row } = options;
  const notes = row.notes ?? "";
  const counterpart = otherSide(row);

  const cell = (look: string) =>
    h.button
      .class(cn(look, "cursor-pointer truncate text-left"))
      .attr("type", "button")
      .on("click", onEdit);

  return TableRow(h, {
    key: row.postingId,
    onOpen: onEdit,
    class: cn(
      options.selected && "bg-accent/60 hover:bg-accent/70",
      options.open && "bg-accent hover:bg-accent",
    ),
    children: [
      Checkbox(h, {
        key: "select",
        label: "Select",
        checked: options.selected,
        onToggle: () => options.onSelect,
        class: cn(
          !options.selecting && "opacity-0 group-hover/row:opacity-100 focus-visible:opacity-100",
        ),
      }),
      h.button
        .class(cn(COLUMN.date, "cursor-pointer text-left text-muted-foreground tabular-nums"))
        .attr("type", "button")
        .on("click", onEdit)
        .children(day(book, row.date)),
      options.severalAccounts
        ? h.button
            .class(
              cn(
                COLUMN.account,
                "cursor-pointer truncate text-left text-muted-foreground hover:underline",
              ),
            )
            .attr("type", "button")
            .on("click", options.onOpenAccount)
            .children(row.accountName)
        : null,
      cell(COLUMN.payee).children(row.payee ?? h.span.class("text-muted-foreground").children("—")),
      cell(cn(COLUMN.notes, "text-muted-foreground"))
        .attr("aria-label", notes === "" ? "Notes" : undefined)
        .children(notes),
      cell(
        cn(
          COLUMN.category,
          counterpart === null && "text-warning-foreground",
          row.counterpart.kind === "transfer" && "text-muted-foreground italic",
        ),
      )
        .attr("title", splitWords(book, row))
        .children(counterpart ?? "Categorize"),
      h.span
        .class(COLUMN.payment)
        .children(row.amount < 0 ? Money(h, book, { amount: -row.amount, tone: "none" }) : null),
      h.span
        .class(COLUMN.deposit)
        .children(row.amount > 0 ? Money(h, book, { amount: row.amount, tone: "none" }) : null),
      h.span.class(cn(COLUMN.amount, "tabular-nums")).children(money(book, row.amount)),
      options.showBalance
        ? h.span
            .class(cn(COLUMN.balance, "text-muted-foreground"))
            .children(row.balance === null ? null : Money(h, book, { amount: row.balance }))
        : null,
      clearedButton(h, row, options.onToggleCleared),
      FEATURES.purchases
        ? h.span.class(cn(COLUMN.receipt, "flex")).children(ReceiptMark(h, options.receipts))
        : null,
      FEATURES.purchases ? ReceiptMenu(h, row, options.receipts, options.onAttach) : null,
    ],
  });
};
