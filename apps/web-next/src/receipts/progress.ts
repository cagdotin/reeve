import type { Receipt, ReceiptLine, ReceiptOverview, ReceiptStatus } from "@reeve/contract/catalog";
import { RECEIPT_STAGES, receiptStage, receiptTotals } from "@reeve/contract/receipts";
import type { ReceiptStage } from "@reeve/contract/receipts";
import { plural } from "#components/plural";

type Flag = "balanced" | "matched" | "categorized" | "applied";

export const STEPS: readonly {
  readonly stage: Exclude<ReceiptStage, "finished">;
  readonly flag: Flag;
  readonly done: string;
  readonly open: string;
  readonly waiting: string;
}[] = [
  {
    stage: "balance",
    flag: "balanced",
    done: "Balanced",
    open: "Unbalanced",
    waiting: "balance next",
  },
  { stage: "match", flag: "matched", done: "Matched", open: "Unmatched", waiting: "match next" },
  {
    stage: "categorize",
    flag: "categorized",
    done: "Categorized",
    open: "Uncategorized",
    waiting: "categorize next",
  },
  { stage: "apply", flag: "applied", done: "Applied", open: "Not applied", waiting: "apply next" },
];

export const statusWords = (status: Pick<ReceiptStatus, Flag>) =>
  STEPS.map((step) => (status[step.flag] ? step.done : step.open));

type StepStatus = Pick<
  ReceiptStatus,
  Flag | "difference" | "expectedTotal" | "lineCount" | "paidAmount" | "uncategorizedLines"
>;

interface StepFacts {
  readonly status: StepStatus;
  readonly total: number;
  readonly format: (amount: number) => string;
}

interface StepWords {
  readonly label: string;
  readonly detail: string;
}

export interface NextStep extends StepWords {
  readonly stage: ReceiptStage;
}

const WORDS: Record<ReceiptStage, (facts: StepFacts) => StepWords> = {
  balance: ({ format, status, total }) =>
    status.lineCount === 0
      ? {
          label: "No lines yet",
          detail: `Type the lines as the receipt prints them, up to ${format(total)}.`,
        }
      : {
          label: `${format(Math.abs(status.difference))} off`,
          detail: `The lines and adjustments come to ${format(status.expectedTotal)}, the total is ${format(total)}.`,
        },
  match: ({ format, status, total }) => {
    if (status.paidAmount === 0) {
      return { label: "Link a payment", detail: "No transaction pays this receipt yet." };
    }

    const left = Math.abs(total) - Math.abs(status.paidAmount);

    return {
      label: left > 0 ? `${format(left)} left to link` : `${format(-left)} overpaid`,
      detail: `Linked payments come to ${format(status.paidAmount)} of ${format(total)}.`,
    };
  },
  categorize: ({ status }) =>
    status.lineCount === 0
      ? { label: "Add lines", detail: "A receipt with no lines has nothing to split." }
      : {
          label: `Categorize ${plural(status.uncategorizedLines, "line")}`,
          detail: "Applying needs a budget category for every line.",
        },
  apply: () => ({
    label: "Apply it",
    detail: "It adds up and is paid. Its transaction does not carry the split yet.",
  }),
  finished: () => ({
    label: "Finished",
    detail: "It adds up, is paid, and its transaction carries the split.",
  }),
};

export const nextStep = (
  status: StepStatus,
  total: number,
  format: (amount: number) => string,
): NextStep => {
  const stage = receiptStage(status);

  return total === 0
    ? {
        stage,
        label: "Total is zero",
        detail: "A receipt's total can't be zero. Enter what was paid.",
      }
    : { stage, ...WORDS[stage]({ status, total, format }) };
};

export const liveStatus = (
  receipt: Pick<Receipt, "adjustments" | "payments" | "total" | "status"> & {
    readonly lines: readonly Pick<ReceiptLine, "id" | "lineTotal">[];
  },
  liveTotals: Readonly<Record<string, number>>,
): ReceiptStatus => ({
  ...receipt.status,
  ...receiptTotals({
    lines: receipt.lines.map((line) => ({ lineTotal: liveTotals[line.id] ?? line.lineTotal })),
    adjustments: receipt.adjustments,
    payments: receipt.payments,
    total: receipt.total,
  }),
});

export interface FlowStage {
  readonly stage: ReceiptStage;
  readonly arriving: number;
  readonly waiting: number;
  readonly passing: number;
}

export const pipelineFlow = (pipeline: ReceiptOverview["pipeline"]): FlowStage[] => {
  let arriving = 0;

  for (const stage of RECEIPT_STAGES) {
    arriving += pipeline[stage];
  }

  return RECEIPT_STAGES.map((stage) => {
    const waiting = pipeline[stage];
    const passing = stage === "finished" ? arriving : arriving - waiting;
    const flow = { stage, arriving, waiting, passing };
    arriving -= waiting;

    return flow;
  });
};
