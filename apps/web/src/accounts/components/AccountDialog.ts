import { Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui/button";
import { Dialog } from "@reeve/ui/dialog";
import { writeTo } from "#api/book-data";
import { whenDone } from "#api/operation";
import { CreateAccount } from "#api/operations";
import { OpenBook } from "#books/components/OpenBook";
import { Navigation } from "#navigation";
import { AccountDraftSchema, BLANK_ACCOUNT, newAccount } from "../account-draft.ts";
import { accountFields } from "./account-fields.ts";

const AccountDialogMessage = UiSchema.TaggedEnum({
  ChangedDraft: { draft: AccountDraftSchema },
  Submitted: {},
  Closed: {},
  SucceededCreateAccount: { account: Schema.String },
});

export const AccountDialogEvents = UiSchema.TaggedEnum({ Closed: {} });

export const AccountDialog = Html.component({
  name: "AccountDialog",
  props: Schema.Struct({ open: Schema.Boolean }),
  model: AccountDraftSchema,
  message: AccountDialogMessage,
  events: AccountDialogEvents,
  reads: { book: OpenBook },
}).make({
  init: () => BLANK_ACCOUNT,
  update: {
    ChangedDraft: ($, { draft }) => $.set(draft),
    Submitted: ($) => {
      const account = newAccount($.reads.book, $.model);
      return account === null
        ? $.model
        : $.run(
            CreateAccount.make(writeTo($.reads.book, account)).pipe(
              Command.map(
                whenDone(({ id }) => AccountDialogMessage.SucceededCreateAccount({ account: id })),
              ),
            ),
          );
    },
    Closed: ($) => $.emit(AccountDialogEvents.Closed()),
    SucceededCreateAccount: ($, { account }) =>
      $.set(BLANK_ACCOUNT)
        .emit(AccountDialogEvents.Closed())
        .run(Navigation.Register.push({ params: { account } }).pipe(Command.asNoop)),
  },
  view: (h, draft) =>
    Dialog(h, {
      key: "account",
      open: h.props.open,
      title: "Add account",
      description:
        "A starting balance is booked against opening balances; on a budget account it becomes money to budget.",
      class: "max-w-md",
      panelClass: "grid gap-4",
      onClose: AccountDialogMessage.Closed(),
      onSubmit: AccountDialogMessage.Submitted(),
      children: accountFields(h, {
        draft,
        autofocus: true,
        onChange: (change) => AccountDialogMessage.ChangedDraft({ draft: { ...draft, ...change } }),
      }),
      footer: [
        Button(h, {
          type: "submit",
          disabled: newAccount(h.reads.book, draft) === null,
          loading: h.isRunning(CreateAccount),
        }).children("Add account"),
      ],
    }),
});
