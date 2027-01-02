import type { ReceiptCheck, ReceiptOverview } from "@reeve/contract/catalog";
import type { AttentionCheck } from "#components/attention";
import { plural } from "#components/plural";

interface ReceiptAttention extends AttentionCheck {
  readonly check: ReceiptCheck;
}

const counted = (count: number, one: string, several: string) => (count === 1 ? one : several);

export const attentionItems = (
  attention: ReceiptOverview["attention"],
  format: (amount: number) => string,
): ReceiptAttention[] => [
  {
    id: "payment",
    check: "payment_found",
    count: attention.paymentFound,
    open: counted(
      attention.paymentFound,
      "receipt has a payment to confirm",
      "receipts have a payment to confirm",
    ),
    title: "A transaction likely pays them, but not surely enough to link it without you.",
  },
  {
    id: "off",
    check: "off",
    count: attention.off,
    open: counted(
      attention.off,
      `receipt doesn't add up, by ${format(attention.offAmount)}`,
      `receipts don't add up, by ${format(attention.offAmount)} in all`,
    ),
    title: "Their lines and adjustments miss the total by more than a cent.",
  },
  {
    id: "mismatch",
    check: "line_mismatch",
    count: attention.lineMismatch,
    open: counted(
      attention.lineMismatch,
      "receipt has a line that differs from quantity × price",
      "receipts have a line that differs from quantity × price",
    ),
    title: "A line's total is more than a cent from its quantity × price: often a misread number.",
  },
  {
    id: "duplicate",
    check: "possible_duplicate",
    count: attention.possibleDuplicates,
    open: "receipts may be the same one added twice",
    title:
      "The same day and total as another receipt, and the same or a similar store, or none. Both count in item spending: delete the copy, or link each to its own transaction.",
  },
  {
    id: "uncategorized",
    check: "uncategorized_lines",
    count: attention.uncategorizedLines,
    open: `${counted(attention.uncategorizedLines, "receipt has", "receipts have")} ${plural(attention.uncategorizedLineCount, "line")} without a category`,
    title: "Lines with no budget category of their own or through an item category or product.",
  },
  {
    id: "unapplied",
    check: "unapplied",
    count: attention.unapplied,
    open: counted(
      attention.unapplied,
      "receipt is ready to apply to its transaction",
      "receipts are ready to apply to their transaction",
    ),
    title:
      "Paid, with every line categorized, but the transaction does not carry the split. One you split by hand on purpose also reads this way: applying rewrites it.",
  },
];
