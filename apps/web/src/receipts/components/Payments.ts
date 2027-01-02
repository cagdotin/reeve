import { PaidOutside, Receipt } from "@reeve/contract/catalog";
import type { MatchCandidate, ReceiptPayment } from "@reeve/contract/catalog";
import { PAID_OUTSIDE } from "@reeve/contract/receipts";
import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui/button";
import { Disclosure } from "@reeve/ui/disclosure";
import { Icon } from "@reeve/ui/icon";
import { CircleCheck, Ellipsis, Link, List, Unlink } from "@reeve/ui/icons";
import { Menu } from "@reeve/ui/menu";
import { Spinner } from "@reeve/ui/spinner";
import { writeAt } from "#api/book-data";
import { LinkPayment, SuggestMatches, UnlinkPayment, UpdateReceipt } from "#api/operations";
import { Money } from "#books/components/Money";
import { OpenBook } from "#books/components/OpenBook";
import { day } from "#books/format";
import { AppRoute } from "#routes";
import { PAID_OUTSIDE_LABELS } from "../progress.ts";
import { SplitPreview } from "./SplitPreview.ts";

const MATCHES = 6;

const PaymentsMessage = UiSchema.TaggedEnum({
  ClickedLink: { transaction: Schema.String },
  ClickedConfirm: { transaction: Schema.String, amount: Schema.Int },
  ClickedRuleOut: { transaction: Schema.String },
  ClickedUnlink: { transaction: Schema.String },
  ClickedPaid: { how: Schema.NullOr(PaidOutside) },
});

const PaymentsDefinition = Html.component({
  name: "Payments",
  props: Schema.Struct({ receipt: Receipt }),
  model: Schema.Struct({ linking: Schema.NullOr(Schema.String) }),
  message: PaymentsMessage,
  reads: { book: OpenBook },
  queries: {
    matches: {
      query: SuggestMatches,
      args: ({ props: { receipt }, reads }) =>
        receipt.total === 0 || receipt.status.matched
          ? undefined
          : {
              params: { book: reads.book.id, id: receipt.id },
              query: { limit: MATCHES },
            },
    },
  },
});

const ROW = "flex flex-wrap items-center gap-x-3 gap-y-2";

const WORDS = "grid min-w-0 flex-1 basis-60";

const HINT = "text-xs text-muted-foreground";

interface PaidBy {
  readonly date: string;
  readonly account: string | null;
  readonly accountId: string | null;
}

const where = PaymentsDefinition.fragment((h, { account, accountId, date }: PaidBy) =>
  h.span.children(
    `${day(h.reads.book, date)} · `,
    accountId === null
      ? (account ?? "Transfer")
      : h.a
          .class("hover:underline")
          .attr("href", AppRoute.Register.href({ params: { account: accountId } }))
          .children(account ?? ""),
  ),
);

const PaymentMenu = PaymentsDefinition.fragment((h, payment: ReceiptPayment) =>
  Menu(h, {
    key: `payment-${payment.transactionId}`,
    align: "end",
    groups: [
      {
        id: "payment",
        items: [
          ...(payment.accountId === null
            ? []
            : [
                {
                  value: "account",
                  label: "Open the account",
                  icon: List,
                  href: AppRoute.Register.href({ params: { account: payment.accountId } }),
                },
              ]),
          ...(payment.linkedBy === "reeve"
            ? [{ value: "confirm", label: "Confirm link", icon: CircleCheck }]
            : []),
          { value: "unlink", label: "Unlink", icon: Unlink },
        ],
      },
    ],
    onPick: (value) => {
      const { amount, transactionId: transaction } = payment;
      if (value === "confirm") {
        return PaymentsMessage.ClickedConfirm({ transaction, amount });
      }
      return value === "unlink" ? PaymentsMessage.ClickedUnlink({ transaction }) : undefined;
    },
    trigger: (trigger) =>
      trigger({
        element: Button(h, { size: "icon", variant: "ghost" })
          .attr("aria-label", "Payment actions")
          .children(Icon(h, Ellipsis)),
      }),
  }),
);

const Payment = PaymentsDefinition.fragment((h, payment: ReceiptPayment) => {
  const { book } = h.reads;
  const { receipt } = h.props;
  const { amount, transactionAmount, transactionId } = payment;
  return h.div
    .key(transactionId)
    .class("grid gap-1")
    .children(
      h.div
        .class(ROW)
        .children(
          h.div
            .class(WORDS)
            .children(
              h.span
                .class("truncate font-medium")
                .children(`Paid by ${payment.payee ?? "no payee"}`),
              h.span
                .class(HINT)
                .children(
                  where(h, payment),
                  payment.linkedBy === "reeve"
                    ? h.span
                        .attr(
                          "title",
                          "reeve found this payment. Unlink it if it is another purchase.",
                        )
                        .children(" · Linked by itself")
                    : null,
                ),
            ),
          h.span
            .class("text-right")
            .children(
              Money(h, book, { amount, tone: "none" }),
              amount === -transactionAmount
                ? null
                : h.span
                    .class("block", HINT)
                    .children("of ", Money(h, book, { amount: -transactionAmount, tone: "none" })),
            ),
          PaymentMenu(h, payment),
        ),
      SplitPreview(h, {
        key: transactionId,
        props: {
          receipt: receipt.id,
          payment,
          automatic: receipt.autoApplied,
          lineCount: receipt.status.lineCount,
          uncategorized: receipt.status.uncategorizedLines,
        },
      }),
    );
});

interface Linking {
  readonly linking: string | null;
  readonly best: boolean;
}

const Match = PaymentsDefinition.fragment(
  (h, match: MatchCandidate, { best, linking }: Linking) => {
    const { book } = h.reads;
    const { transactionId } = match;
    return h.div
      .key(transactionId)
      .class(ROW)
      .children(
        h.div
          .class(WORDS)
          .children(
            h.span
              .class("truncate", best && "font-medium")
              .children(
                best ? `Paid by ${match.payee ?? "no payee"}?` : (match.payee ?? "No payee"),
              ),
            h.span.class(HINT).children(where(h, match), ` · ${match.reasons.join(" · ")}`),
          ),
        Money(h, book, { amount: -match.amount, tone: "none" }),
        best
          ? Button(h, { variant: "ghost" })
              .attr("title", "reeve won't link this transaction to this receipt")
              .on("click", PaymentsMessage.ClickedRuleOut({ transaction: transactionId }))
              .children("Not this one")
          : null,
        Button(h, {
          variant: best ? "default" : "outline",
          loading: h.isRunning(LinkPayment) && linking === transactionId,
        })
          .on("click", PaymentsMessage.ClickedLink({ transaction: transactionId }))
          .children(Icon(h, Link), "Link"),
      );
  },
);

const NothingFound = PaymentsDefinition.fragment((h, ruledOut: number) =>
  h.div
    .class(WORDS)
    .children(
      h.span.class("font-medium").children("No payment found"),
      h.span
        .class(HINT)
        .children(
          `No ${ruledOut === 0 ? "" : "other "}transaction from 3 days before to 10 days after has this amount. reeve looks again after every sync and import.`,
        ),
    ),
);

const PaidOtherwise = PaymentsDefinition.fragment((h) =>
  h.div
    .class("flex flex-wrap items-center gap-1")
    .children(
      PAID_OUTSIDE.map((how) =>
        Button(h, { variant: "outline" })
          .key(how)
          .attr("title", "No transaction in this book will pay it")
          .on("click", PaymentsMessage.ClickedPaid({ how }))
          .children(PAID_OUTSIDE_LABELS[how]),
      ),
    ),
);

const othersLabel = (count: number, ruledOut: boolean) => {
  if (ruledOut) {
    return `${count} you ruled out`;
  }
  return count === 1 ? "1 other" : `${count} others`;
};

const Matches = PaymentsDefinition.fragment((h, linking: string | null) => {
  const { matches } = h.queries;
  if (AsyncResult.isInitial(matches)) {
    return Spinner(h);
  }
  const candidates = AsyncResult.getOrElse(matches, () => []);
  const best = candidates.find(({ refused }) => !refused);
  const others = candidates.filter((each) => each !== best);
  const unpaid = h.props.receipt.payments.length === 0;
  return h.div.class("grid gap-3").children(
    best === undefined
      ? h.div.class(ROW).children(NothingFound(h, others.length), unpaid ? PaidOtherwise(h) : null)
      : Match(h, best, { best: true, linking }),
    best === undefined && others.length === 0
      ? null
      : h.div.class("flex flex-wrap items-start justify-between gap-x-3 gap-y-2").children(
          others.length === 0
            ? null
            : h.div.class("min-w-0 flex-1 basis-60").children(
                Disclosure(h, {
                  key: "others",
                  label: othersLabel(others.length, best === undefined),
                  children: h.div
                    .class("grid gap-2 pt-2")
                    .children(others.map((each) => Match(h, each, { best: false, linking }))),
                }),
              ),
          best !== undefined && unpaid ? PaidOtherwise(h) : null,
        ),
  );
});

export const Payments = PaymentsDefinition.make({
  init: () => ({ linking: null }),
  update: ($, message) => {
    const { receipt } = $.props;
    const params = { book: $.reads.book.id, receipt: receipt.id };
    const ruleOut = (transaction: string) =>
      $.run(UnlinkPayment.make({ params, payload: { transaction } }).pipe(Command.asNoop));
    return PaymentsMessage.match(message, {
      ClickedLink: ({ transaction }) =>
        $.evolve({ linking: transaction }).run(
          LinkPayment.make({ params, payload: { transaction } }).pipe(Command.asNoop),
        ),
      ClickedConfirm: ({ amount, transaction }) =>
        $.run(LinkPayment.make({ params, payload: { amount, transaction } }).pipe(Command.asNoop)),
      ClickedRuleOut: ({ transaction }) => ruleOut(transaction),
      ClickedUnlink: ({ transaction }) => ruleOut(transaction),
      ClickedPaid: ({ how }) =>
        $.run(
          UpdateReceipt.make(writeAt($.reads.book, receipt.id, { paidOutside: how })).pipe(
            Command.asNoop,
          ),
        ),
    });
  },
  view: (h, { linking }) => {
    const { paidOutside, payments, status, total } = h.props.receipt;
    return h.section
      .class("grid gap-3 border-b px-3 py-3 text-sm")
      .attr("aria-label", "Payment")
      .children(
        paidOutside === null
          ? null
          : h.div.class(ROW).children(
              h.div
                .class(WORDS)
                .children(
                  h.span.class("font-medium").children(PAID_OUTSIDE_LABELS[paidOutside]),
                  h.span.class(HINT).children("No transaction in this book pays it."),
                ),
              Button(h, { variant: "ghost" })
                .on("click", PaymentsMessage.ClickedPaid({ how: null }))
                .children("Look for a payment"),
            ),
        payments.map((payment) => Payment(h, payment)),
        status.matched || total === 0 ? null : Matches(h, linking),
        total === 0 ? h.p.class(HINT).children("Enter what was paid to link a payment.") : null,
      );
  },
});
