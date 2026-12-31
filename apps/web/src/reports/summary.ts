import type { Book } from "@reeve/contract";
import { money } from "#books/format";
import { hundredths } from "./labels.ts";
import type { SummaryMeta } from "./settings.ts";

export type SummaryContent = NonNullable<SummaryMeta["content"]>;

type ContentType = SummaryContent["type"];

export const CONTENTS: readonly { readonly value: ContentType; readonly label: string }[] = [
  { value: "sum", label: "Sum" },
  { value: "avgPerMonth", label: "Average per month" },
  { value: "avgPerYear", label: "Average per year" },
  { value: "avgPerTransact", label: "Average per transaction" },
  { value: "percentage", label: "Percentage" },
];

export const DIVISOR_LABELS: Readonly<Record<ContentType, string>> = {
  sum: "Months",
  avgPerMonth: "Months",
  avgPerYear: "Years",
  avgPerTransact: "Transactions",
  percentage: "Divisor",
};

export const summaryText = (book: Book, value: number, percentage: boolean): string =>
  percentage ? `${hundredths(value).toLocaleString()}%` : money(book, Math.round(value));
