import type { ListedReceipt, Receipt, ReceiptStatus } from "@reeve/contract/catalog";
import type { PaidOutside } from "@reeve/contract/receipts";
import { plural } from "#components/plural";

export const PAID_OUTSIDE_LABELS: Record<PaidOutside, string> = {
  cash: "Paid in cash",
  elsewhere: "Paid elsewhere",
};

type StandingTone = "warning" | "todo" | "quiet" | "done";

export interface Standing {
  readonly label: string;
  readonly tone: StandingTone;
}

interface StandingFacts {
  readonly receipt: Pick<ListedReceipt, "date" | "paidOutside" | "paymentFound" | "total"> & {
    readonly status: Pick<
      ReceiptStatus,
      | "applied"
      | "balanced"
      | "difference"
      | "lineCount"
      | "matched"
      | "paidAmount"
      | "uncategorizedLines"
    >;
  };
  readonly firstTransaction: string | null;
  readonly format: (amount: number) => string;
}

const partlyPaid = ({ format, receipt: { status, total } }: StandingFacts): Standing => {
  const left = Math.abs(total) - Math.abs(status.paidAmount);
  return left > 0
    ? { label: `${format(left)} left to pay`, tone: "warning" }
    : { label: `${format(-left)} overpaid`, tone: "warning" };
};

const unpaid = ({ firstTransaction, receipt }: StandingFacts): Standing => ({
  label:
    firstTransaction !== null && receipt.date < firstTransaction
      ? "Before this book starts"
      : "No payment found",
  tone: "quiet",
});

export const standingOf = (facts: StandingFacts): Standing => {
  const { format, receipt } = facts;
  const { paidOutside, paymentFound, status, total } = receipt;
  if (total === 0) {
    return { label: "Total is zero", tone: "warning" };
  }
  if (status.lineCount > 0 && !status.balanced) {
    return { label: `${format(Math.abs(status.difference))} off`, tone: "warning" };
  }
  if (!status.matched && status.paidAmount !== 0) {
    return partlyPaid(facts);
  }
  if (paymentFound) {
    return { label: "Confirm payment", tone: "todo" };
  }
  if (status.lineCount === 0) {
    return { label: "Add lines", tone: "todo" };
  }
  if (status.uncategorizedLines > 0) {
    return { label: `Categorize ${plural(status.uncategorizedLines, "line")}`, tone: "todo" };
  }
  if (!status.matched) {
    return unpaid(facts);
  }
  if (!status.applied) {
    return { label: "Not applied", tone: "todo" };
  }
  return {
    label: paidOutside === null ? "Finished" : PAID_OUTSIDE_LABELS[paidOutside],
    tone: "done",
  };
};

export interface Check {
  readonly id: string;
  readonly label: string;
  readonly title: string;
  readonly passed: boolean;
}

const check = (
  id: string,
  title: string,
  passed: boolean,
  [yes, no]: readonly [string, string],
) => ({
  id,
  title,
  passed,
  label: passed ? yes : no,
});

export const checksOf = ({
  paidOutside,
  status,
  warnings,
}: Pick<Receipt, "paidOutside" | "status" | "warnings">): readonly Check[] =>
  status.lineCount === 0
    ? []
    : [
        check("balanced", "The lines and adjustments add up to the total", status.balanced, [
          "Adds up",
          "Doesn't add up",
        ]),
        check(
          "priced",
          "Each line is its quantity × price",
          warnings.every(({ code }) => code !== "line_total_mismatch"),
          ["Prices match", "A price differs"],
        ),
        check("categorized", "Every line has a category", status.uncategorizedLines === 0, [
          "Categorized",
          `${status.uncategorizedLines} to categorize`,
        ]),
        check("paid", "Its payment covers the total", status.matched, [
          paidOutside === null ? "Paid" : PAID_OUTSIDE_LABELS[paidOutside],
          "Not paid",
        ]),
        ...(paidOutside === null
          ? [
              check("applied", "Its transaction carries the split", status.applied, [
                "Applied",
                "Not applied",
              ]),
            ]
          : []),
      ];
