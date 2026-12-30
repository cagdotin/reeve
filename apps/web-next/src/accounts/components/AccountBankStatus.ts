import type { Book } from "@reeve/contract";
import type { BankLink } from "@reeve/contract/catalog";
import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button, ButtonLink } from "@reeve/ui-next/button";
import { Icon } from "@reeve/ui-next/icon";
import { RefreshCw } from "@reeve/ui-next/icons";
import { Spinner } from "@reeve/ui-next/spinner";
import { OpenBook } from "#books/components/OpenBook";
import { money } from "#books/format";
import { AppRoute } from "#routes";
import { PageAlert } from "#shell/components/PageAlert";
import { bankProblem } from "../bank-problem.ts";
import { bankDifference, lastFetched } from "../bank.ts";
import { BankStatus } from "../queries/BankStatus.ts";
import { FetchFromBank } from "../services/FetchFromBank.ts";

const AccountBankStatusMessage = UiSchema.TaggedEnum({ ClickedFetch: {} });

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
  props: Schema.Struct({ account: Schema.String }),
  model: Schema.Null,
  message: AccountBankStatusMessage,
  reads: { book: OpenBook },
  queries: {
    banks: { query: BankStatus, args: ({ reads }) => ({ params: { book: reads.book.id } }) },
  },
}).make({
  init: () => null,
  update: ($) =>
    $.run(FetchFromBank.make({ book: $.reads.book.id, account: $.props.account, force: false })),
  view: (h) => {
    const banks = AsyncResult.getOrElse(h.queries.banks, () => null);
    const link = banks?.links.find(({ account }) => account === h.props.account);
    const fetching = h.isRunning(FetchFromBank);

    return h.div.class("contents").children(
      link === undefined
        ? null
        : [
            standing(h, h.reads.book, link),
            h.span
              .key("fetched")
              .class("text-xs text-muted-foreground md:hidden")
              .children(lastFetched(link)),
            Button(h, { variant: "ghost", disabled: fetching })
              .key("fetch")
              .attr("title", lastFetched(link))
              .on("click", AccountBankStatusMessage.ClickedFetch())
              .children(
                fetching ? Spinner(h) : Icon(h, RefreshCw),
                h.span.class("max-md:sr-only").children("Fetch from bank"),
              ),
          ],
    );
  },
});
