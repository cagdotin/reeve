import { BankLink } from "@reeve/contract/catalog";
import { Schema } from "effect";
import { Command, Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { bankDifference, lastFetched } from "#accounts/bank";
import { bankProblem } from "#accounts/bank-problem";
import { FetchFromBank } from "#accounts/services/FetchFromBank";
import { describeFailure, FailureSchema } from "#api/failure";
import { OpenBook } from "#books/components/OpenBook";
import { money } from "#books/format";
import { notifyFailure } from "#toasts/services/Notify";
import { UnlinkBankAccount } from "../services/UnlinkBankAccount.ts";
import { LeftOutDialog } from "./LeftOutDialog.ts";

const LinkRowMessage = UiSchema.TaggedEnum({
  ClickedFetch: {},
  ClickedLeftOut: {},
  ClosedLeftOut: {},
  ClickedUnlink: {},
  FailedUnlink: FailureSchema.fields,
});

export const LinkRow = Html.component({
  name: "LinkRow",
  props: Schema.Struct({ link: BankLink }),
  model: Schema.Struct({ leftOut: Schema.Boolean }),
  message: LinkRowMessage,
  reads: { book: OpenBook },
}).make({
  init: () => ({ leftOut: false }),
  update: {
    ClickedFetch: ($) =>
      $.run(
        FetchFromBank.make({
          book: $.reads.book.id,
          account: $.props.link.account,
          force: false,
        }),
      ),
    ClickedLeftOut: ($) => $.evolve({ leftOut: true }),
    ClosedLeftOut: ($) => $.evolve({ leftOut: false }),
    ClickedUnlink: ($) =>
      $.run(
        UnlinkBankAccount.make({
          params: { book: $.reads.book.id, account: $.props.link.account },
        }).pipe(
          Command.match({
            onSuccess: () => Component.noop,
            onFailure: (problem) => LinkRowMessage.FailedUnlink(describeFailure(problem)),
          }),
        ),
      ),
    FailedUnlink: ($, problem) => $.run(notifyFailure(problem)),
  },
  view: (h, { leftOut }) => {
    const { link } = h.props;
    const { book } = h.reads;
    const difference = bankDifference(link);

    const problem =
      bankProblem(link) ?? (link.status === "rate_limited" ? link.statusMessage : null);

    return h.div.class("flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:gap-6").children(
      h.div
        .class("min-w-0 flex-1")
        .children(
          h.div
            .class("truncate text-sm font-medium")
            .children(
              `${link.accountName} `,
              h.span.class("font-normal text-muted-foreground").children(link.bank),
            ),
          h.div
            .class("text-xs text-muted-foreground")
            .children(`${lastFetched(link)}, from ${link.historyStart}`),
          link.bankBalance === null
            ? null
            : h.div
                .class("text-xs text-muted-foreground")
                .children(
                  `Bank says ${money(book, link.bankBalance)}, cleared here ${money(book, link.cleared)}`,
                  difference === null || difference === 0
                    ? null
                    : h.span
                        .class("text-warning-foreground")
                        .children(` (${money(book, difference)} off the bank)`),
                ),
          problem === null
            ? null
            : h.div.class("text-xs text-warning-foreground").children(problem),
        ),
      h.div.class("flex flex-wrap gap-2").children(
        Button(h, { variant: "outline", disabled: h.isRunning(FetchFromBank) })
          .attr("aria-label", `Fetch ${link.accountName}`)
          .on("click", LinkRowMessage.ClickedFetch())
          .children("Fetch"),
        Button(h, { variant: "ghost" })
          .on("click", LinkRowMessage.ClickedLeftOut())
          .children("Left out…"),
        Button(h, { variant: "ghost" })
          .attr("aria-label", `Unlink ${link.accountName}`)
          .on("click", LinkRowMessage.ClickedUnlink())
          .children("Unlink"),
      ),
      LeftOutDialog(h, {
        props: { open: leftOut, account: link.account, accountName: link.accountName },
        onEmit: { Closed: () => LinkRowMessage.ClosedLeftOut() },
      }),
    );
  },
});
