import { Account } from "@reeve/contract";
import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { Dialog } from "@reeve/ui-next/dialog";
import { LabeledField } from "@reeve/ui-next/field";
import { ChoiceSelect } from "@reeve/ui-next/select";
import { inBook } from "#api/book-data";
import { describeFailure, FailureSchema } from "#api/failure";
import { OpenBook } from "#books/components/OpenBook";
import { CategorySelect } from "#categories/components/CategorySelect";
import { ListCategories } from "#categories/queries/ListCategories";
import { Money } from "#books/components/Money";
import { notifyFailure } from "#toasts/services/Notify";
import { ListAccounts } from "../queries/ListAccounts.ts";
import { CloseAccount } from "../services/CloseAccount.ts";

const DestinationSchema = UiSchema.TaggedEnum({
  Account: { id: Schema.String },
  Category: { id: Schema.String },
});

const CloseDialogMessage = UiSchema.TaggedEnum({
  PickedAccount: { account: Schema.String },
  PickedCategory: { category: Schema.NullOr(Schema.String) },
  ClickedClose: {},
  Closed: {},
  FailedClose: FailureSchema.fields,
});

export const CloseDialogEvents = UiSchema.TaggedEnum({ Closed: {} });

const isAccount = Schema.is(DestinationSchema.cases.Account);

const isCategory = Schema.is(DestinationSchema.cases.Category);

export const CloseDialog = Html.component({
  name: "CloseDialog",
  props: Schema.Struct({ account: Account, open: Schema.Boolean }),
  model: Schema.Struct({ destination: Schema.NullOr(DestinationSchema) }),
  message: CloseDialogMessage,
  events: CloseDialogEvents,
  reads: { book: OpenBook },
  queries: {
    accounts: { query: ListAccounts, args: ({ reads }) => inBook(reads.book, {}) },
    categories: {
      query: ListCategories,
      args: ({ reads }) => ({ params: { book: reads.book.id } }),
    },
  },
}).make({
  init: () => ({ destination: null }),
  update: {
    PickedAccount: ($, { account }) =>
      $.evolve({ destination: DestinationSchema.Account({ id: account }) }),
    PickedCategory: ($, { category }) =>
      $.evolve({
        destination: category === null ? null : DestinationSchema.Category({ id: category }),
      }),
    ClickedClose: ($) => {
      const { destination } = $.model;

      const payload =
        destination === null
          ? {}
          : DestinationSchema.match(destination, {
              Account: ({ id }) => ({ transferAccount: id }),
              Category: ({ id }) => ({ category: id }),
            });

      return $.run(
        CloseAccount.make({
          params: { book: $.reads.book.id, id: $.props.account.id },
          payload,
        }).pipe(
          Command.match({
            onSuccess: () => CloseDialogMessage.Closed(),
            onFailure: (problem) => CloseDialogMessage.FailedClose(describeFailure(problem)),
          }),
        ),
      );
    },
    Closed: ($) => $.emit(CloseDialogEvents.Closed()),
    FailedClose: ($, problem) => $.run(notifyFailure(problem)),
  },
  view: (h, { destination }) => {
    const { account } = h.props;
    const holds = account.balance !== 0;
    const groups = AsyncResult.getOrElse(h.queries.categories, () => null);

    const others = AsyncResult.getOrElse(h.queries.accounts, () => []).filter(
      ({ id }) => id !== account.id,
    );

    const target = isAccount(destination)
      ? others.find(({ id }) => id === destination.id)
      : undefined;

    const shared = {
      key: "close",
      open: h.props.open,
      class: "max-w-sm",
      title: `Close ${account.name}`,
      onClose: CloseDialogMessage.Closed(),
      footer: [
        Button(h, { variant: "ghost" }).on("click", CloseDialogMessage.Closed()).children("Cancel"),
        Button(h, { variant: "destructive", disabled: holds && destination === null })
          .on("click", CloseDialogMessage.ClickedClose())
          .children("Close account"),
      ],
    } as const;

    if (!holds) {
      return Dialog(h, {
        ...shared,
        description: "A closed account keeps its transactions; one without any is deleted.",
      });
    }

    return Dialog(h, {
      ...shared,
      panelClass: "grid gap-3",
      description: h.span.children(
        "It still holds ",
        Money(h, h.reads.book, { amount: account.balance }),
        `. Move it to another account${account.onBudget ? ", or into a budget category," : ""} first.`,
      ),
      children: [
        LabeledField(h, "Transfer the balance to", () =>
          ChoiceSelect(h, {
            key: "account",
            props: {
              label: "Transfer the balance to",
              placeholder: "Choose an account",
              items: others.map(({ id, name }) => ({ value: id, label: name })),
              value: isAccount(destination) ? destination.id : null,
            },
            onEmit: { Picked: ({ value }) => CloseDialogMessage.PickedAccount({ account: value }) },
          }),
        ),
        !account.onBudget || groups === null
          ? null
          : LabeledField(h, "Or count it against a category", () =>
              CategorySelect(h, {
                groups,
                income: true,
                value: isCategory(destination) ? destination.id : null,
                onPick: (category) => CloseDialogMessage.PickedCategory({ category }),
              }),
            ),
        target === undefined || target.onBudget === account.onBudget
          ? null
          : h.p
              .class("text-xs text-muted-foreground")
              .children("This transfer moves money across the budget's edge."),
      ],
    });
  },
});
