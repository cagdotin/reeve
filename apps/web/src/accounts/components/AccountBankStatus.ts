import type { Book } from "@reeve/contract";
import type { BankLink } from "@reeve/contract/catalog";
import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button, ButtonLink } from "@reeve/ui/button";
import { Icon } from "@reeve/ui/icon";
import { RefreshCw } from "@reeve/ui/icons";
import { Spinner } from "@reeve/ui/spinner";
import { Tooltip } from "@reeve/ui/tooltip";
import { ofBook } from "#api/book-data";
import { BankStatus } from "#api/operations";
import { OpenBook } from "#books/components/OpenBook";
import { money } from "#books/format";
import { AppRoute } from "#routes";
import { PageAlert } from "#shell/components/PageAlert";
import { bankProblem } from "../bank-problem.ts";
import { bankDifference, lastSynced } from "../bank.ts";
import { scopedAccount, scopeTitle } from "../scope.ts";
import { BankSync, BankSyncMessage } from "./BankSync.ts";

const AccountBankStatusMessage = UiSchema.TaggedEnum({
  ClickedSync: { accounts: Schema.Array(Schema.String) },
});

const standing = <M>(h: Html.H<M>, book: Book, link: BankLink) => {
  const problem = bankProblem(link);
  const difference = bankDifference(link);
  if (problem !== undefined) {
    return PageAlert(h, {
      key: "bank-problem",
      variant: "warning",
      title: problem,
      action: ButtonLink(h, AppRoute.Settings.href({ params: { section: "banks" } }), {
        variant: "ghost",
      }).children("Open Banks"),
    });
  }

  return difference === null || difference === 0
    ? null
    : PageAlert(h, {
        key: "bank-difference",
        variant: "warning",
        title: `${money(book, difference)} off the bank`,
        description: "Your cleared balance minus what the bank says.",
      });
};

export const AccountBankStatus = Html.component({
  name: "AccountBankStatus",
  props: Schema.Struct({ scope: Schema.String, accounts: Schema.Array(Schema.String) }),
  model: Schema.Null,
  message: AccountBankStatusMessage,
  reads: { book: OpenBook, sync: BankSync },
  queries: {
    banks: { query: BankStatus, args: ofBook },
  },
}).make({
  init: () => null,
  update: ($, { accounts }) =>
    $.send(BankSync, BankSyncMessage.RequestedSync({ book: $.reads.book.id, accounts })),
  view: (h) => {
    const { accounts, scope } = h.props;
    const { book, sync } = h.reads;
    const banks = AsyncResult.getOrElse(h.queries.banks, () => null);
    const links = banks?.links.filter(({ account }) => accounts.includes(account)) ?? [];
    const only = scopedAccount(scope) === null ? undefined : links[0];
    const label = `Sync ${only?.accountName ?? scopeTitle(scope, "").toLowerCase()}`;
    return h.div.class("contents").children(
      only === undefined
        ? null
        : [
            standing(h, book, only),
            h.span
              .key("synced")
              .class("text-xs text-muted-foreground md:hidden")
              .children(lastSynced(only)),
          ],
      links.length === 0
        ? null
        : Tooltip(h, {
            key: "sync",
            text: only === undefined ? label : [label, lastSynced(only)],
            side: "bottom",
            view: (trigger) =>
              trigger(Button(h, { variant: "ghost", disabled: sync.syncing }))
                .attr("aria-label", label)
                .on(
                  "click",
                  AccountBankStatusMessage.ClickedSync({
                    accounts: links.map(({ account }) => account),
                  }),
                )
                .children(sync.syncing ? Spinner(h) : Icon(h, RefreshCw), "Sync"),
          }),
    );
  },
});
