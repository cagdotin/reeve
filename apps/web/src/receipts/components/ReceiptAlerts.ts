import { CategoryGroup } from "@reeve/contract";
import { Receipt } from "@reeve/contract/catalog";
import type { ReceiptWarning } from "@reeve/contract/catalog";
import { Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button, ButtonLink } from "@reeve/ui/button";
import { writeAt } from "#api/book-data";
import { UpdateReceipt } from "#api/operations";
import { OpenBook } from "#books/components/OpenBook";
import { money } from "#books/format";
import { CategorySelect } from "#categories/components/CategorySelect";
import { plural } from "#components/plural";
import { Pane } from "#pane/components/Pane";
import { AppRoute } from "#routes";
import { PageAlert } from "#shell/components/PageAlert";
import { receiptPane, ReceiptRequestSchema } from "../request.ts";

const ReceiptAlertsMessage = UiSchema.TaggedEnum({
  ClickedBalance: {},
  ClickedEdit: {},
  ClickedLine: { line: Schema.String },
  PickedCategory: { category: Schema.NullOr(Schema.String) },
});

const PAYMENT_CODES: ReadonlySet<ReceiptWarning["code"]> = new Set([
  "unpaid",
  "overpaid",
  "overclaimed",
]);

const ReceiptAlertsDefinition = Html.component({
  name: "ReceiptAlerts",
  props: Schema.Struct({ receipt: Receipt, groups: Schema.Array(CategoryGroup) }),
  model: Schema.Null,
  message: ReceiptAlertsMessage,
  reads: { book: OpenBook, pane: Pane },
});

const Mismatches = ReceiptAlertsDefinition.fragment((h, warnings: readonly ReceiptWarning[]) => {
  const off = warnings.filter(({ code }) => code === "line_total_mismatch");
  const [first] = off;
  const line = first?.lineId ?? null;
  return first === undefined || line === null
    ? null
    : PageAlert(h, {
        key: "receipt-mismatch",
        variant: "warning",
        title:
          off.length === 1 ? first.message : `${off.length} lines differ from quantity × price`,
        action: Button(h, { variant: "ghost" })
          .on("click", ReceiptAlertsMessage.ClickedLine({ line }))
          .children(off.length === 1 ? "Open line" : "Open the first"),
      });
});

export const ReceiptAlerts = ReceiptAlertsDefinition.make({
  init: () => null,
  update: {
    ClickedBalance: ($) =>
      $.run(
        UpdateReceipt.make(
          writeAt($.reads.book, $.props.receipt.id, {
            adjustments: [
              {
                kind: "rounding",
                amount: $.props.receipt.status.difference,
                description: "Difference",
              },
            ],
          }),
        ).pipe(Command.asNoop),
      ),
    ClickedEdit: ($) =>
      $.send(Pane, receiptPane.open(ReceiptRequestSchema.Editing({ receipt: $.props.receipt }))),
    ClickedLine: ($, { line: id }) => {
      const line = $.props.receipt.lines.find((each) => each.id === id);
      return line === undefined
        ? $.model
        : $.send(Pane, receiptPane.open(ReceiptRequestSchema.EditingLine({ line })));
    },
    PickedCategory: ($, { category }) =>
      category === null
        ? $.model
        : $.run(
            UpdateReceipt.make(
              writeAt($.reads.book, $.props.receipt.id, {
                lines: $.props.receipt.lines.flatMap(({ effectiveBudgetCategoryId, id }) =>
                  effectiveBudgetCategoryId === null ? [{ id, budgetCategoryId: category }] : [],
                ),
              }),
            ).pipe(Command.asNoop),
          ),
  },
  view: (h) => {
    const { groups, receipt } = h.props;
    const { duplicates, payments, status, total, warnings } = receipt;
    const { difference, lineCount, uncategorizedLines } = status;
    const [other] = duplicates;
    return h.div.class("contents").children(
      total === 0
        ? PageAlert(h, {
            key: "receipt-zero",
            variant: "warning",
            title: "The total is zero. Enter what was paid.",
            action: Button(h, { variant: "ghost" })
              .on("click", ReceiptAlertsMessage.ClickedEdit())
              .children("Edit"),
          })
        : null,
      other === undefined
        ? null
        : PageAlert(h, {
            key: "receipt-duplicate",
            variant: "warning",
            title:
              duplicates.length === 1
                ? "Another receipt has the same day and total."
                : `${duplicates.length} other receipts have the same day and total.`,
            description: payments.some(({ linkedBy }) => linkedBy === "reeve")
              ? "Delete one if they are the same purchase. If not, link each to its own transaction, or confirm this link if both have one."
              : "Delete one if they are the same purchase, or link each to its own transaction.",
            action: ButtonLink(h, AppRoute.Receipt.href({ params: { receipt: other } }), {
              variant: "ghost",
            }).children("Open the other"),
          }),
      lineCount === 0 || status.balanced
        ? null
        : PageAlert(h, {
            key: "receipt-balance",
            variant: "warning",
            title: `${money(h.reads.book, Math.abs(difference))} ${difference > 0 ? "missing from" : "more than"} the total.`,
            action: Button(h, { variant: "ghost", loading: h.isRunning(UpdateReceipt) })
              .on("click", ReceiptAlertsMessage.ClickedBalance())
              .children("Balance with an adjustment"),
          }),
      Mismatches(h, warnings),
      uncategorizedLines === 0
        ? null
        : PageAlert(h, {
            key: "receipt-categories",
            variant: "warning",
            title: `${plural(uncategorizedLines, "line")} without a category.`,
            ...(uncategorizedLines > 1 && {
              action: h.div.class("w-44").children(
                CategorySelect(h, {
                  key: "categorize-rest",
                  label: "Category for the rest",
                  placeholder: "Categorize all as…",
                  groups,
                  value: null,
                  class: "w-full",
                  onPick: (category) => ReceiptAlertsMessage.PickedCategory({ category }),
                }),
              ),
            }),
          }),
      payments.length === 0
        ? null
        : warnings.flatMap(({ code, message }) =>
            PAYMENT_CODES.has(code)
              ? [PageAlert(h, { key: `receipt-${code}`, variant: "warning", title: message })]
              : [],
          ),
    );
  },
});
