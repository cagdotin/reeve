import { NotFound } from "@reeve/contract";
import type { DashboardPage, ReportType, SavedReportInfo } from "@reeve/contract/catalog";
import { Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import type { Loaded } from "#shell/components/Page";
import { placedWidget, savedReport } from "./source.ts";
import type { ReportSourceValue } from "./source.ts";

const isNotFound = Schema.is(NotFound);

interface Asked {
  readonly report: string | undefined;
  readonly widget: string | undefined;
}

interface Answers {
  readonly saved: Loaded<SavedReportInfo>;
  readonly pages: Loaded<readonly DashboardPage[]>;
}

type Found =
  | { readonly saved: ReportSourceValue | null; readonly missing: boolean }
  | { readonly waiting: Loaded<unknown> };

const held = (saved: ReportSourceValue | null): Found => ({ saved, missing: saved === null });

export const findSource = (
  type: ReportType,
  { report, widget }: Asked,
  { pages, saved }: Answers,
): Found => {
  if (widget !== undefined) {
    return Option.match(AsyncResult.value(pages), {
      onSome: (value) => held(placedWidget(value, widget, type)),
      onNone: () => ({ waiting: pages }),
    });
  }
  if (report === undefined) {
    return { saved: null, missing: false };
  }
  if (Option.exists(AsyncResult.error(saved), isNotFound)) {
    return held(null);
  }
  return Option.match(AsyncResult.value(saved), {
    onSome: (info) => held(savedReport(info, type)),
    onNone: () => ({ waiting: saved }),
  });
};
