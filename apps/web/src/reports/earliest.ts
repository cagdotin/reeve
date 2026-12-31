import type { Book } from "@reeve/contract";
import type { CustomReportResult } from "@reeve/contract/catalog";
import { monthOf } from "@reeve/contract/rules";
import { Option } from "effect";
import { AsyncResult } from "effect/reactivity";
import { writeTo } from "#api/book-data";
import { RunCustomReport } from "./queries/RunCustomReport.ts";

export const earliestQuery = {
  query: RunCustomReport,
  args: ({ reads }: { readonly reads: { readonly book: Book } }) =>
    writeTo(reads.book, { dateRange: "All time", mode: "total", groupBy: "Account" }),
};

export const earliestMonth = <E>(
  result: AsyncResult.AsyncResult<CustomReportResult, E>,
): string | undefined =>
  AsyncResult.value(result).pipe(
    Option.map(({ start }) => monthOf(start)),
    Option.getOrUndefined,
  );
