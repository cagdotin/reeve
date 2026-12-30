import { ReceiptPayment } from "@reeve/contract/catalog";
import type { SplitPreview as SplitPreviewResult } from "@reeve/contract/catalog";
import { Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { Swatch } from "@reeve/ui-next/charts/parts";
import { SplitBar } from "@reeve/ui-next/charts/strips";
import { seriesColor } from "@reeve/ui-next/charts/theme";
import { Icon } from "@reeve/ui-next/icon";
import { CircleCheck, Split } from "@reeve/ui-next/icons";
import { Spinner } from "@reeve/ui-next/spinner";
import { describeFailure, FailureSchema } from "#api/failure";
import { Money } from "#books/components/Money";
import { OpenBook } from "#books/components/OpenBook";
import { day, money } from "#books/format";
import { PageAlert } from "#shell/components/PageAlert";
import { Notify, notifyFailure } from "#toasts/services/Notify";
import { SplitPreview as SplitPreviewQuery } from "../queries/SplitPreview.ts";
import { ApplyReceipt } from "../services/ApplyReceipt.ts";

const SplitPreviewMessage = UiSchema.TaggedEnum({
  ClickedApply: {},
  SucceededApply: {},
  FailedApply: FailureSchema.fields,
});

const SplitPreviewDefinition = Html.component({
  name: "SplitPreview",
  props: Schema.Struct({
    receipt: Schema.String,
    payment: ReceiptPayment,
    several: Schema.Boolean,
    automatic: Schema.Boolean,
    ready: Schema.Boolean,
  }),
  model: Schema.Struct({ refused: Schema.NullOr(Schema.String) }),
  message: SplitPreviewMessage,
  reads: { book: OpenBook },
  queries: {
    preview: {
      query: SplitPreviewQuery,
      args: ({ props, reads }) =>
        props.ready
          ? {
              params: { book: reads.book.id, id: props.receipt },
              query: { transaction: props.payment.transactionId },
            }
          : undefined,
    },
  },
});

const HINT = "text-xs text-muted-foreground";

const ApplyButton = SplitPreviewDefinition.fragment((h, variant: "default" | "outline") =>
  Button(h, { variant, class: "justify-self-start", loading: h.isRunning(ApplyReceipt) })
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

  return h.div.class("contents").children(
    SplitBar(
      h,
      splits.map(({ amount, categoryId }, slot) => ({
        key: categoryId ?? "uncategorized",
        value: -amount,
        slot,
      })),
    ),
    h.ul.class("grid gap-1").children(
      splits.map(({ amount, category, categoryId }, slot) =>
        h.li
          .key(categoryId ?? "uncategorized")
          .class("flex items-center gap-2")
          .children(
            splits.length > 1
              ? Swatch(h, { color: seriesColor(slot), class: "size-2 rounded-[2px]" })
              : null,
            h.span.class("min-w-0 flex-1 truncate").children(category),
            Money(h, book, { amount: -amount, tone: "none" }),
          ),
      ),
    ),
    h.p
      .class("text-[11px] text-muted-foreground")
      .children(remainderLine(preview, (amount) => money(book, amount))),
    applied
      ? h.span
          .class("flex items-center gap-1.5 text-xs text-success-foreground")
          .children(
            Icon(h, CircleCheck, "size-3.5"),
            h.props.automatic
              ? "Applied automatically: the transaction carries this split."
              : "The transaction carries this split.",
          )
      : ApplyButton(h, "default"),
  );
});

export const SplitPreview = SplitPreviewDefinition.make({
  init: () => ({ refused: null }),
  update: {
    ClickedApply: ($) =>
      $.evolve({ refused: null }).run(
        ApplyReceipt.make({
          params: { book: $.reads.book.id, id: $.props.receipt },
          payload: { transaction: $.props.payment.transactionId },
        }).pipe(
          Command.match({
            onSuccess: () => SplitPreviewMessage.SucceededApply(),
            onFailure: (problem) => SplitPreviewMessage.FailedApply(describeFailure(problem)),
          }),
        ),
      ),
    SucceededApply: ($) => $.run(Notify.make({ type: "success", title: "Split the transaction" })),
    FailedApply: ($, failure) => $.evolve({ refused: failure.message }).run(notifyFailure(failure)),
  },
  view: (h, { refused }) => {
    const { payment, ready, several } = h.props;
    const { preview } = h.queries;

    const problem = AsyncResult.isFailure(preview)
      ? Option.map(AsyncResult.error(preview), (failure) => describeFailure(failure).message)
      : Option.none();

    const said = ready ? Option.getOrNull(problem) : refused;

    return h.div.class("grid gap-2 text-[13px]").children(
      several
        ? h.span
            .class(HINT)
            .children(`${payment.payee ?? "No payee"} · ${day(h.reads.book, payment.date)}`)
        : null,
      ready && AsyncResult.isInitial(preview) ? Spinner(h, "mx-auto") : null,
      said === null
        ? null
        : PageAlert(h, {
            key: `split-${payment.transactionId}`,
            variant: "error",
            title: said,
          }),
      ready ? null : ApplyButton(h, "outline"),
      Option.match(AsyncResult.value(preview), {
        onNone: () => null,
        onSome: (value) => (ready ? Shown(h, value) : null),
      }),
    );
  },
});
