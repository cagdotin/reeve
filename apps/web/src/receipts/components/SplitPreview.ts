import { ReceiptPayment } from "@reeve/contract/catalog";
import type { SplitPreview as SplitPreviewResult } from "@reeve/contract/catalog";
import { Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui/button";
import { Icon } from "@reeve/ui/icon";
import { CircleCheck, Split } from "@reeve/ui/icons";
import { Spinner } from "@reeve/ui/spinner";
import { writeAt } from "#api/book-data";
import { describeFailure, FailureSchema } from "#api/failure";
import { TryApplyReceipt, SplitPreview as SplitPreviewQuery } from "#api/operations";
import { OpenBook } from "#books/components/OpenBook";
import { money } from "#books/format";
import { plural } from "#components/plural";
import { failureOf } from "#shell/components/Page";
import { PageAlert } from "#shell/components/PageAlert";
import { Notify, notifyFailure } from "#toasts/services/Notify";

const SplitPreviewMessage = UiSchema.TaggedEnum({
  ClickedApply: {},
  SucceededApply: {},
  FailedApply: FailureSchema.fields,
});

const isReady = ({ lineCount, uncategorized }: { lineCount: number; uncategorized: number }) =>
  lineCount > 0 && uncategorized === 0;

const SplitPreviewDefinition = Html.component({
  name: "SplitPreview",
  props: Schema.Struct({
    receipt: Schema.String,
    payment: ReceiptPayment,
    automatic: Schema.Boolean,
    lineCount: Schema.Finite,
    uncategorized: Schema.Finite,
  }),
  model: Schema.Null,
  message: SplitPreviewMessage,
  reads: { book: OpenBook },
  queries: {
    preview: {
      query: SplitPreviewQuery,
      args: ({ props, reads }) =>
        isReady(props)
          ? {
              params: { book: reads.book.id, id: props.receipt },
              query: { transaction: props.payment.transactionId },
            }
          : undefined,
    },
  },
});

const ApplyButton = SplitPreviewDefinition.fragment((h, disabled: boolean) =>
  Button(h, { disabled, loading: h.isRunning(TryApplyReceipt) })
    .on("click", SplitPreviewMessage.ClickedApply())
    .children(Icon(h, Split), "Apply to transaction"),
);

const remainderLine = (
  { remainder, spread }: SplitPreviewResult,
  format: (n: number) => string,
) => {
  if (spread) {
    return "What the receipt does not cover (a tip, a fee) is spread over its categories, so the splits add up to the bank's amount.";
  }
  return remainder === null
    ? "Tax and discounts are spread over the categories in proportion to their lines."
    : `${format(Math.abs(remainder.amount))} is on no receipt and stays on its current category.`;
};

const Shown = SplitPreviewDefinition.fragment((h, preview: SplitPreviewResult) => {
  const { book } = h.reads;
  const { applied, splits } = preview;
  const format = (amount: number) => money(book, amount);
  return h.div.class("flex flex-wrap items-center gap-x-3 gap-y-2").children(
    h.p
      .class("min-w-0 flex-1 basis-60 tabular-nums")
      .attr("title", remainderLine(preview, format))
      .children(splits.map(({ amount, category }) => `${category} ${format(-amount)}`).join(" · ")),
    applied
      ? h.span
          .class("flex items-center gap-1.5 text-success-foreground")
          .attr(
            "title",
            h.props.automatic ? "Give a line another category to change the split." : undefined,
          )
          .children(
            Icon(h, CircleCheck, "size-3.5"),
            h.props.automatic ? "Applied by itself" : "Applied to the transaction",
          )
      : ApplyButton(h, false),
  );
});

const waitingFor = (lineCount: number, uncategorized: number) =>
  lineCount === 0
    ? "Add its lines to split the transaction by category."
    : `Categorize ${plural(uncategorized, "more line")} to split the transaction.`;

export const SplitPreview = SplitPreviewDefinition.make({
  init: () => null,
  update: {
    ClickedApply: ($) =>
      $.run(
        TryApplyReceipt.make(
          writeAt($.reads.book, $.props.receipt, { transaction: $.props.payment.transactionId }),
        ).pipe(
          Command.match({
            onSuccess: () => SplitPreviewMessage.SucceededApply(),
            onFailure: (problem) => SplitPreviewMessage.FailedApply(describeFailure(problem)),
          }),
        ),
      ),
    SucceededApply: ($) => $.run(Notify.make({ type: "success", title: "Split the transaction" })),
    FailedApply: ($, failure) => $.run(notifyFailure(failure)),
  },
  view: (h) => {
    const { lineCount, payment, uncategorized } = h.props;
    const { preview } = h.queries;
    if (!isReady(h.props)) {
      return h.div
        .class("flex flex-wrap items-center gap-x-3 gap-y-2 text-xs text-muted-foreground")
        .children(
          h.p.class("min-w-0 flex-1 basis-60").children(waitingFor(lineCount, uncategorized)),
          ApplyButton(h, true),
        );
    }
    return h.div.class("text-xs text-muted-foreground").children(
      AsyncResult.isInitial(preview) ? Spinner(h) : null,
      Option.match(failureOf(preview), {
        onNone: () => null,
        onSome: ({ message }) =>
          PageAlert(h, {
            key: `split-${payment.transactionId}`,
            variant: "error",
            title: message,
          }),
      }),
      Option.match(AsyncResult.value(preview), {
        onNone: () => null,
        onSome: (value) => Shown(h, value),
      }),
    );
  },
});
