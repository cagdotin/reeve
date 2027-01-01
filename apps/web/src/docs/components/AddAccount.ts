import type { Account } from "@reeve/contract";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui/button";
import { AccountDraftSchema, BLANK_ACCOUNT, newAccount } from "#accounts/account-draft";
import { accountFields } from "#accounts/components/account-fields";
import { allOfBook, writeTo } from "#api/book-data";
import { whenDone } from "#api/operation";
import { CreateAccount, ListAccounts } from "#api/operations";
import { Money } from "#books/components/Money";
import { OpenBook } from "#books/components/OpenBook";
import { AppRoute } from "#routes";
import { QueryBody } from "#shell/components/Page";
import { LivePart } from "./live-part.ts";

const AddAccountMessage = UiSchema.TaggedEnum({
  ChangedDraft: { draft: AccountDraftSchema },
  Submitted: {},
  SucceededCreateAccount: {},
});

const AddAccountDefinition = Html.component({
  name: "AddAccount",
  model: AccountDraftSchema,
  message: AddAccountMessage,
  reads: { book: OpenBook },
  queries: { accounts: { query: ListAccounts, args: allOfBook } },
});

const accountList = AddAccountDefinition.fragment((h, accounts: readonly Account[]) =>
  accounts.length === 0
    ? h.p.class("text-muted-foreground").children("No accounts yet. Your first one shows up here.")
    : h.ul.children(
        accounts.map(({ balance, id, name, onBudget }) =>
          h.li
            .key(id)
            .class("flex items-center justify-between gap-4 border-b py-2 last:border-b-0")
            .children(
              h.a
                .class("min-w-0 truncate underline-offset-2 hover:underline")
                .attr("href", AppRoute.Register.href({ params: { account: id } }))
                .children(name),
              h.span
                .class("flex shrink-0 items-center gap-2")
                .children(
                  onBudget
                    ? null
                    : h.span.class("text-xs text-muted-foreground").children("Off budget"),
                  Money(h, h.reads.book, { amount: balance }),
                ),
            ),
        ),
      ),
);

export const AddAccount = AddAccountDefinition.make({
  init: () => BLANK_ACCOUNT,
  update: {
    ChangedDraft: ($, { draft }) => $.set(draft),
    Submitted: ($) => {
      const account = newAccount($.reads.book, $.model);
      return account === null
        ? $.model
        : $.run(
            CreateAccount.make(writeTo($.reads.book, account)).pipe(
              Command.map(whenDone(() => AddAccountMessage.SucceededCreateAccount())),
            ),
          );
    },
    SucceededCreateAccount: ($) => $.set(BLANK_ACCOUNT),
  },
  view: (h, draft) => {
    const { book } = h.reads;
    return LivePart(h, {
      title: "Your accounts",
      book: book.settings.name,
      children: h.div.class("grid grid-cols-[minmax(0,1fr)] gap-5").children(
        QueryBody(h, h.queries.accounts, (accounts) => accountList(h, accounts)),
        h.form
          .class("grid grid-cols-[minmax(0,1fr)] gap-4 border-t pt-4")
          .attr("aria-label", "Add an account")
          .on("submit", AddAccountMessage.Submitted())
          .children(
            accountFields(h, {
              draft,
              autofocus: false,
              onChange: (change) =>
                AddAccountMessage.ChangedDraft({ draft: { ...draft, ...change } }),
            }),
            h.div.children(
              Button(h, {
                type: "submit",
                disabled: newAccount(book, draft) === null,
                loading: h.isRunning(CreateAccount),
              }).children("Add account"),
            ),
          ),
      ),
    });
  },
});
