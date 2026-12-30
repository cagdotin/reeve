import { Receipt } from "@reeve/contract/catalog";
import type { MatchCandidate, ReceiptPayment } from "@reeve/contract/catalog";
import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Badge } from "@reeve/ui-next/badge";
import { Button } from "@reeve/ui-next/button";
import { Icon } from "@reeve/ui-next/icon";
import { Check, Link, Search, Unlink } from "@reeve/ui-next/icons";
import { Spinner } from "@reeve/ui-next/spinner";
import { FailureSchema } from "#api/failure";
import { reported } from "#api/reported";
import { Money } from "#books/components/Money";
import { OpenBook } from "#books/components/OpenBook";
import { day } from "#books/format";
import { AppRoute } from "#routes";
import { PageAlert } from "#shell/components/PageAlert";
import { notifyFailure } from "#toasts/services/Notify";
import { SuggestMatches } from "../queries/SuggestMatches.ts";
import { LinkPayment } from "../services/LinkPayment.ts";
import { UnlinkPayment } from "../services/UnlinkPayment.ts";

const MATCHES = 6;

const PaymentsMessage = UiSchema.TaggedEnum({
  ClickedFind: {},
  ClickedLink: { transaction: Schema.String },
  ClickedUnlink: { transaction: Schema.String },
  FailedWrite: FailureSchema.fields,
});

const PaymentsModel = Schema.Struct({
  finding: Schema.Boolean,
  linking: Schema.NullOr(Schema.String),
});

const isFinding = ({ payments, total }: Receipt, { finding }: typeof PaymentsModel.Type) =>
  total !== 0 && (finding || payments.length === 0);

const PaymentsDefinition = Html.component({
  name: "Payments",
  props: Schema.Struct({ receipt: Receipt }),
  model: PaymentsModel,
  message: PaymentsMessage,
  reads: { book: OpenBook },
  queries: {
    matches: {
      query: SuggestMatches,
      args: ({ model, props, reads }) =>
        isFinding(props.receipt, model)
          ? {
              params: { book: reads.book.id, id: props.receipt.id },
              query: { limit: MATCHES },
            }
          : undefined,
    },
  },
});

const HINT = "text-xs text-muted-foreground";

const Payment = PaymentsDefinition.fragment((h, payment: ReceiptPayment) => {
  const { book } = h.reads;
  const { accountId, amount, transactionAmount, transactionId } = payment;

  return h.div
    .key(transactionId)
    .class("flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-[13px]")
    .children(
      h.div.class("grid min-w-0 flex-1").children(
        h.span.class("truncate").children(payment.payee ?? "No payee"),
        h.span.class("truncate", HINT).children(
          `${day(book, payment.date)} · `,
          accountId === null
            ? (payment.account ?? "Transfer")
            : h.a
                .class("hover:underline")
                .attr("href", AppRoute.Register.href({ params: { account: accountId } }))
                .children(payment.account ?? ""),
        ),
      ),
      h.div
        .class("grid justify-items-end")
        .children(
          Money(h, book, { amount, tone: "none" }),
          amount === -transactionAmount
            ? null
            : h.span
                .class("text-[11px] text-muted-foreground")
                .children("of ", Money(h, book, { amount: -transactionAmount, tone: "none" })),
        ),
      payment.applied ? Badge(h, { variant: "success" }).children("Applied") : null,
      Button(h, { size: "icon-xs", variant: "ghost" })
        .attrs({ "aria-label": "Unlink", title: "Unlink: the transaction stays as it is" })
        .on("click", PaymentsMessage.ClickedUnlink({ transaction: transactionId }))
        .children(Icon(h, Unlink)),
    );
});

const Match = PaymentsDefinition.fragment((h, match: MatchCandidate, linking: string | null) => {
  const { book } = h.reads;
  const { sure, transactionId } = match;

  return h.div
    .key(transactionId)
    .class("grid gap-1 rounded-lg border border-dashed px-2.5 py-1.5 text-[13px]")
    .children(
      h.div.class("flex items-center gap-2").children(
        h.span.class("min-w-0 flex-1 truncate").children(match.payee ?? "No payee"),
        Money(h, book, { amount: -match.amount, tone: "none" }),
        Button(h, {
          variant: sure ? "default" : "outline",
          loading: h.isRunning(LinkPayment) && linking === transactionId,
        })
          .on("click", PaymentsMessage.ClickedLink({ transaction: transactionId }))
          .children(Icon(h, Link), "Link"),
      ),
      h.div.class("flex flex-wrap items-center gap-1 text-[11px] text-muted-foreground").children(
        h.span(`${day(book, match.date)} · ${match.account}`),
        Badge(h, { variant: sure ? "success" : "outline", size: "sm" }).children(
          sure ? Icon(h, Check) : null,
          `${Math.round(match.score * 100)}%`,
        ),
        match.reasons.map((reason) =>
          h.span.key(reason).class("rounded bg-muted px-1").children(reason),
        ),
      ),
    );
});

const Matches = PaymentsDefinition.fragment((h, linking: string | null) => {
  const { matches } = h.queries;

  if (AsyncResult.isInitial(matches)) {
    return h.div.class("flex justify-center p-3").children(Spinner(h));
  }

  const candidates = AsyncResult.getOrElse(matches, () => []);

  return h.div.class("grid gap-1.5").children(
    h.span
      .class(HINT)
      .children(
        candidates.length === 0
          ? "No transaction within 3 days before to 10 days after for this amount."
          : "Transactions that may pay it",
      ),
    candidates.map((match) => Match(h, match, linking)),
  );
});

const failed = Command.match(reported(PaymentsMessage.FailedWrite));

export const Payments = PaymentsDefinition.make({
  init: () => ({ finding: false, linking: null }),
  update: ($, message) => {
    const params = { book: $.reads.book.id, receipt: $.props.receipt.id };

    return PaymentsMessage.match(message, {
      ClickedFind: () => $.evolve({ finding: true }),
      ClickedLink: ({ transaction }) =>
        $.evolve({ linking: transaction }).run(
          LinkPayment.make({ params, payload: { transaction } }).pipe(failed),
        ),
      ClickedUnlink: ({ transaction }) =>
        $.run(UnlinkPayment.make({ params, payload: { transaction } }).pipe(failed)),
      FailedWrite: (problem) => $.run(notifyFailure(problem)),
    });
  },
  view: (h, model) => {
    const { receipt } = h.props;
    const { payments, status, total } = receipt;
    const payable = total !== 0;
    const finding = isFinding(receipt, model);

    return h.div.class("grid gap-2").children(
      !finding && payable && !status.matched
        ? Button(h, { variant: "ghost", class: "justify-self-start" })
            .on("click", PaymentsMessage.ClickedFind())
            .children(Icon(h, Search), "Find matching transaction")
        : null,
      payments.map((payment) => Payment(h, payment)),
      finding ? Matches(h, model.linking) : null,
      payable
        ? null
        : h.p
            .class(HINT)
            .children("A receipt's total can't be zero. Enter what was paid to link a payment."),
      payable && payments.length === 0
        ? h.p
            .class(HINT)
            .children("A cash purchase needs a transaction on a cash account to link to.")
        : null,
      receipt.warnings.flatMap(({ code, message }) =>
        code === "unpaid" || code === "overpaid"
          ? [PageAlert(h, { key: `receipt-${code}`, variant: "warning", title: message })]
          : [],
      ),
    );
  },
});
