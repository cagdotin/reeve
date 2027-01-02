import { Account, Book, CategoryGroup, Payee, RegisterRow } from "@reeve/contract";
import { today } from "@reeve/contract/rules";
import { Schema } from "effect";
import { Command, Mount, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui/button";
import { Checkbox } from "@reeve/ui/checkbox";
import { exactMatch } from "@reeve/ui/choice";
import type { Choice } from "@reeve/ui/choice";
import { cn } from "@reeve/ui/cn";
import { Label } from "@reeve/ui/field";
import { Icon } from "@reeve/ui/icon";
import { ArrowLeft, Check, Plus, Split, Trash2, X } from "@reeve/ui/icons";
import { TextInput } from "@reeve/ui/input";
import { Picker } from "@reeve/ui/picker";
import { TextArea } from "@reeve/ui/textarea";
import { writeAt, writeTo } from "#api/book-data";
import { describeFailure } from "#api/failure";
import { TryCreateTransaction, TryUpdateTransaction } from "#api/operations";
import { money } from "#books/format";
import { Pane, PaneMessage } from "#pane/components/Pane";
import { PaneFrame } from "#pane/components/PaneFrame";
import { PaneActions, PaneField, PaneSection } from "#pane/form";
import { TransactionReceipts } from "#receipts/components/TransactionReceipts";
import { TransactionRules } from "#rules/components/TransactionRules";
import { draftForPayee, RuleDraftSchema } from "#rules/draft";
import type { RuleDraft } from "#rules/draft";
import {
  accountChoices,
  categoryIn,
  counterpartChoices,
  lineChoices,
  payeeChoices,
} from "../choices.ts";
import {
  changed,
  createInput,
  draftFrom,
  EntryChangeSchema,
  EntryDraftSchema,
  isSameDraft,
  isSplit,
  leftToSplit,
  LineChangeSchema,
  planEntry,
  splitUp,
  updateInput,
  withLine,
  withNewLine,
  withoutLine,
} from "../entry.ts";
import type { EntryDraft, Line } from "../entry.ts";
import { transactionPane, TransactionRequestSchema } from "../request.ts";
import { SubmitKey } from "../services/SubmitKey.ts";
import { EntryDetails } from "./EntryDetails.ts";

export const EntryEditorMessage = UiSchema.TaggedEnum({
  UpdatedEntry: { change: EntryChangeSchema },
  UpdatedLine: { line: Schema.Finite, change: LineChangeSchema },
  ClickedSplit: {},
  ClickedAddLine: {},
  ClickedRemoveLine: { line: Schema.Finite },
  SubmittedEntry: {},
  ClickedCancel: {},
  ClickedDelete: {},
  ClickedBack: {},
  RequestedRule: { rule: RuleDraftSchema },
  RequestedNewRule: {},
  RequestedReceipt: {},
  SucceededSave: {},
  FailedSave: { message: Schema.String },
});

export const EntryEditorEvents = UiSchema.TaggedEnum({ RequestedDelete: {}, RequestedBack: {} });

const EntryEditorProps = Schema.Struct({
  book: Book,
  row: Schema.NullOr(RegisterRow),
  account: Schema.NullOr(Schema.String),
  accounts: Schema.Array(Account),
  groups: Schema.Array(CategoryGroup),
  payees: Schema.Array(Payee),
  figure: Schema.optional(Schema.String),
});

type EntrySources = typeof EntryEditorProps.Type;

const ownerOf = ({ account, accounts, row }: EntrySources, draft: EntryDraft) =>
  row?.accountId ?? account ?? exactMatch(accountChoices(accounts), draft.account)?.value;

const choicesFor = (props: EntrySources, draft: EntryDraft) =>
  counterpartChoices({ ...props, owner: ownerOf(props, draft) });

const typedPayee = ({ payees, row }: EntrySources, { payee }: EntryDraft): string | null =>
  exactMatch(payeeChoices(payees), payee)?.value ?? row?.payeeId ?? null;

const sourceOf = (row: RegisterRow) => ({
  transactionId: row.transactionId,
  date: row.date,
  payeeId: row.payeeId,
  payee: row.payee,
  amount: row.amount,
});

const writingRule = (rule: RuleDraft, row: RegisterRow) =>
  transactionPane.open(
    TransactionRequestSchema.WritingRule({ rule }),
    TransactionRequestSchema.Editing({ row }),
  );

const saved = {
  onSuccess: () => EntryEditorMessage.SucceededSave(),
  onFailure: (problem: { readonly message: string }) =>
    EntryEditorMessage.FailedSave({ message: describeFailure(problem).message }),
};

const EntryEditorDefinition = Html.component({
  name: "EntryEditor",
  props: EntryEditorProps,
  model: Schema.Struct({ opened: EntryDraftSchema, draft: EntryDraftSchema }),
  message: EntryEditorMessage,
  events: EntryEditorEvents,
  reads: {
    pane: {
      provider: Pane,
      report: ({ draft, opened }) => ({ dirty: !isSameDraft(draft, opened) }),
      onChange: ({ saveAsked }) => (saveAsked ? EntryEditorMessage.SubmittedEntry() : undefined),
    },
  },
});

const updated = (change: typeof EntryChangeSchema.Type) =>
  EntryEditorMessage.UpdatedEntry({ change });

const amountField = EntryEditorDefinition.fragment(
  (h, field: "deposit" | "payment", label: string, value: string) =>
    PaneField(
      h,
      label,
      TextInput(h, {
        label,
        inputMode: "decimal",
        placeholder: "0.00",
        class: "text-right tabular-nums",
        value,
        onUpdate: (text) => updated({ [field]: text }),
      }),
    ),
);

const splitLine = EntryEditorDefinition.fragment((h, line: Line, choices: readonly Choice[]) => {
  const change = (next: typeof LineChangeSchema.Type) =>
    EntryEditorMessage.UpdatedLine({ line: line.key, change: next });
  return h.div
    .key(`line-${line.key}`)
    .class("grid grid-cols-[minmax(0,1fr)_7rem_auto] gap-1.5")
    .children(
      h.div.class("col-span-3").children(
        Picker(h, {
          key: `split-${line.key}`,
          props: {
            label: "Split category",
            placeholder: "Category",
            items: choices,
            value: line.counterpart,
          },
          onEmit: { Updated: ({ value }) => change({ counterpart: value }) },
        }),
      ),
      TextInput(h, {
        label: "Split memo",
        placeholder: "Memo",
        value: line.memo,
        onUpdate: (memo) => change({ memo }),
      }),
      TextInput(h, {
        label: "Split amount",
        placeholder: "Amount (− out)",
        inputMode: "decimal",
        class: "text-right tabular-nums",
        value: line.amount,
        onUpdate: (amount) => change({ amount }),
      }),
      Button(h, { size: "icon", variant: "ghost" })
        .attr("aria-label", "Remove split line")
        .on("click", EntryEditorMessage.ClickedRemoveLine({ line: line.key }))
        .children(Icon(h, X)),
    );
});

const splitLines = EntryEditorDefinition.fragment(
  (h, draft: EntryDraft, choices: readonly Choice[]) => {
    const { book } = h.props;
    const left = leftToSplit(draft, book);
    return h.div.class("grid gap-3 border-s-2 ps-3").children(
      h.span.class("text-xs font-medium text-muted-foreground").children("Split lines"),
      draft.lines.map((line) => splitLine(h, line, choices)),
      h.div
        .class("flex items-center gap-2 text-xs text-muted-foreground")
        .children(
          Button(h, { variant: "ghost" })
            .on("click", EntryEditorMessage.ClickedAddLine())
            .children(Icon(h, Plus), "Add split line"),
          left === null
            ? null
            : h.span
                .class(cn(left !== 0 && "text-warning-foreground"))
                .children(`${money(book, left)} left to split`),
        ),
    );
  },
);

export const EntryEditor = EntryEditorDefinition.make({
  init: ({ props }) => {
    const { account, accounts, book, row } = props;
    const owner = row?.accountId ?? account;
    const opened = draftFrom({
      book,
      row,
      account: accounts.find(({ id }) => id === owner)?.name ?? "",
      today: today(),
    });
    return { opened, draft: opened };
  },
  update: ($, message) => {
    const { draft } = $.model;
    const { book, row } = $.props;
    return EntryEditorMessage.match(message, {
      UpdatedEntry: ({ change }) => $.evolve({ draft: changed(draft, change) }),
      UpdatedLine: ({ change, line }) => $.evolve({ draft: withLine(draft, line, change) }),
      ClickedSplit: () => $.evolve({ draft: splitUp(draft, book) }),
      ClickedAddLine: () => $.evolve({ draft: withNewLine(draft, book) }),
      ClickedRemoveLine: ({ line }) => $.evolve({ draft: withoutLine(draft, line) }),
      SubmittedEntry: () => {
        const plan = planEntry({
          book,
          draft,
          owner: ownerOf($.props, draft),
          choices: choicesFor($.props, draft),
        });
        if (plan.kind === "refuse") {
          return $.send(Pane, PaneMessage.FailedSave({ message: plan.reason }));
        }
        const saving = $.send(Pane, PaneMessage.StartedSave());
        return row === null
          ? saving.run(
              TryCreateTransaction.make(writeTo(book, createInput(plan.value))).pipe(
                Command.match(saved),
              ),
            )
          : saving.run(
              TryUpdateTransaction.make(
                writeAt(book, row.transactionId, updateInput(plan.value)),
              ).pipe(Command.match(saved)),
            );
      },
      ClickedCancel: () => $.send(Pane, PaneMessage.CancelledEditor()),
      ClickedDelete: () => $.emit(EntryEditorEvents.RequestedDelete()),
      ClickedBack: () => $.emit(EntryEditorEvents.RequestedBack()),
      RequestedRule: ({ rule }) => (row === null ? $.model : $.send(Pane, writingRule(rule, row))),
      RequestedNewRule: () => {
        const payee = typedPayee($.props, draft);
        const category = categoryIn(
          exactMatch(choicesFor($.props, draft), draft.counterpart)?.value,
        );
        return row === null
          ? $.model
          : $.send(Pane, writingRule(payee === null ? {} : draftForPayee(payee, category), row));
      },
      RequestedReceipt: () =>
        row === null
          ? $.model
          : $.send(
              Pane,
              transactionPane.open(
                TransactionRequestSchema.AddingReceipt({ source: sourceOf(row) }),
                TransactionRequestSchema.Editing({ row }),
              ),
            ),
      SucceededSave: () => $.send(Pane, PaneMessage.SucceededSave()),
      FailedSave: (problem) => $.send(Pane, PaneMessage.FailedSave(problem)),
    });
  },
  view: (h, { draft }) => {
    const { account, accounts, figure, groups, payees, row } = h.props;
    const splitting = isSplit(draft);
    const sources = { row, groups, accounts, owner: ownerOf(h.props, draft) };
    const accountField =
      account === null && row === null
        ? Picker(h, {
            key: "account",
            props: {
              label: "Account",
              placeholder: "Account",
              items: accountChoices(accounts),
              value: draft.account,
            },
            onEmit: { Updated: ({ value }) => updated({ account: value }) },
          })
        : h.span.class("flex h-9 items-center truncate text-sm").children(draft.account);

    const fields = PaneSection(h, {
      children: [
        h.div.class("grid grid-cols-2 gap-3").children(
          PaneField(
            h,
            "Date",
            TextInput(h, {
              type: "date",
              label: "Date",
              value: draft.date,
              onUpdate: (date) => updated({ date }),
            }),
          ),
          PaneField(h, "Account", accountField),
        ),
        PaneField(
          h,
          "Payee",
          Picker(h, {
            key: "payee",
            props: {
              label: "Payee",
              placeholder: "Payee",
              items: payeeChoices(payees),
              value: draft.payee,
            },
            onEmit: { Updated: ({ value }) => updated({ payee: value }) },
          }),
        ),
        PaneField(
          h,
          "Category",
          Picker(h, {
            key: "category",
            props: {
              label: "Category",
              placeholder: "Category",
              items: counterpartChoices(sources),
              value: draft.counterpart,
            },
            onEmit: { Updated: ({ value }) => updated({ counterpart: value }) },
          }),
        ),
        splitting ? splitLines(h, draft, lineChoices(sources)) : null,
        h.div
          .class("grid grid-cols-2 gap-3")
          .children(
            amountField(h, "payment", "Payment", draft.payment),
            amountField(h, "deposit", "Deposit", draft.deposit),
          ),
        PaneField(
          h,
          "Notes",
          TextArea(h, {
            label: "Notes",
            placeholder: "Notes",
            value: draft.notes,
            onUpdate: (notes) => updated({ notes }),
          }),
        ),
        Label(h, "text-sm font-normal").children(
          Checkbox(h, {
            key: "cleared",
            label: "Cleared",
            checked: draft.cleared,
            onToggle: (cleared) => updated({ cleared }),
          }),
          "Cleared",
        ),
      ],
    });

    return PaneFrame(h, {
      props: { title: figure ?? (row === null ? "New transaction" : "Transaction") },
      slots: {
        actions:
          figure === undefined
            ? null
            : Button(h, { variant: "ghost" })
                .attr("aria-label", "Back to transactions")
                .on("click", EntryEditorMessage.ClickedBack())
                .children(Icon(h, ArrowLeft), "Transactions"),
        body: h.div.class("grid gap-6").children(
          h.form
            .class("grid gap-6")
            .attr("data-draft", row === null ? "new" : row.transactionId)
            .on("submit", EntryEditorMessage.SubmittedEntry())
            .onMount(SubmitKey().pipe(Mount.map(() => EntryEditorMessage.SubmittedEntry())))
            .children(fields),
          row === null
            ? null
            : TransactionReceipts(h, {
                props: { source: sourceOf(row), canAttach: figure === undefined },
                onEmit: { RequestedNew: () => EntryEditorMessage.RequestedReceipt() },
              }),
          row === null || figure !== undefined
            ? null
            : TransactionRules(h, {
                props: { transaction: row.transactionId, account: row.accountId },
                onEmit: {
                  RequestedRule: ({ rule }) => EntryEditorMessage.RequestedRule({ rule }),
                  RequestedAdd: () => EntryEditorMessage.RequestedNewRule(),
                },
              }),
          row === null ? null : EntryDetails(h, { props: { row } }),
        ),
        footer: PaneActions(h, {
          start: [
            row === null
              ? null
              : Button(h, { variant: "ghost", class: "text-destructive-foreground" })
                  .attr("aria-label", "Delete")
                  .on("click", EntryEditorMessage.ClickedDelete())
                  .children(Icon(h, Trash2), h.span.class("max-sm:hidden").children("Delete")),
            splitting
              ? null
              : Button(h, { variant: "ghost" })
                  .attr("aria-label", "Split")
                  .on("click", EntryEditorMessage.ClickedSplit())
                  .children(Icon(h, Split), h.span.class("max-sm:hidden").children("Split")),
          ],
          children: [
            Button(h, { variant: "ghost" })
              .on("click", EntryEditorMessage.ClickedCancel())
              .children("Cancel"),
            Button(h, { loading: h.reads.pane.saving })
              .on("click", EntryEditorMessage.SubmittedEntry())
              .children(Icon(h, Check), row === null ? "Add" : "Save"),
          ],
        }),
      },
    });
  },
});
