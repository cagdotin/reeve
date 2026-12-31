import type { Book } from "@reeve/contract";
import type { MonteCarloReport } from "@reeve/contract/catalog";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { cn } from "@reeve/ui/cn";
import { surfaceClass } from "@reeve/ui/surface";
import {
  depletionText,
  HOW_IT_WORKS,
  MODEL_NOTES,
  outcomeText,
  SAME_RESULTS,
} from "../../monte-carlo/outcome.ts";
import type { Plan } from "../../monte-carlo/plan.ts";
import { DepletionGraph } from "../graphs/RunGraphs.ts";
import { Amount } from "../report-parts.ts";

export const Panel = <M>(h: Html.H<M>, className?: string) =>
  h.section.class(cn(surfaceClass("card", "grid min-w-0 gap-3 p-4"), className));

const Stat = <M, R>(h: Html.H<M>, label: string, content: View.Content<M, R>) =>
  h.div
    .key(label)
    .class("grid gap-1")
    .children(
      h.span
        .class("text-xs font-medium tracking-wide text-muted-foreground uppercase")
        .children(label),
      content,
    );

const TONES = {
  good: "text-success-foreground",
  doubtful: "text-warning-foreground",
  poor: "text-destructive-foreground",
};

const LARGE = "text-lg font-medium";

interface OutcomeOptions {
  readonly book: Book;
  readonly report: MonteCarloReport;
  readonly startAge: number;
  readonly busy: boolean;
}

export const OutcomePanel = <M>(h: Html.H<M>, { book, busy, report, startAge }: OutcomeOptions) => {
  const { depletion, standing, success, summary, typicalFailure } = outcomeText(report, startAge);
  const amount = (value: number) => Amount(h, book, Math.round(value), { class: LARGE });
  return Panel(h, cn("transition-opacity", busy && "opacity-60")).children(
    h.div
      .class("flex flex-wrap items-start gap-x-10 gap-y-4")
      .children(
        Stat(
          h,
          "Success rate",
          h.span
            .class(cn("text-3xl font-semibold tabular-nums", TONES[standing]))
            .children(success),
        ),
        Stat(h, "Median ending balance", amount(report.medianEndingBalance)),
        Stat(h, "Median total withdrawn", amount(report.medianTotalWithdrawn)),
        Stat(
          h,
          "Chance of running out of money",
          h.span.class(cn(LARGE, "tabular-nums")).children(depletion),
        ),
        typicalFailure === null
          ? null
          : Stat(h, "Typical failure runs out at", h.span.class(LARGE).children(typicalFailure)),
      ),
    h.p.class("text-sm").children(summary),
  );
};

const QUIET = "text-sm text-muted-foreground";

export const DepletionPanel = <M>(h: Html.H<M>, report: MonteCarloReport, startAge: number) => {
  const text = depletionText(report, startAge);
  const heading = h.h2.class("text-sm font-semibold").children("When did the pot run out?");
  return text === null
    ? Panel(h).children(
        heading,
        h.p
          .class(QUIET)
          .children("The pot survived the full time horizon in every simulated scenario."),
      )
    : Panel(h).children(
        heading,
        h.p.class(QUIET).children(text.about),
        DepletionGraph(h, {
          histogram: report.depletionHistogram,
          median: report.medianDepletionYear,
          runs: report.simulationCount,
          startAge,
        }),
        h.p.class(QUIET).children(text.ages),
      );
};

export const AboutPanel = <M>(h: Html.H<M>, model: Plan["returnModel"]) =>
  Panel(h, "text-sm text-muted-foreground [&_p]:max-w-prose").children(
    h.h2.class("text-sm font-semibold text-foreground").children("How does this simulation work?"),
    h.p.children(HOW_IT_WORKS),
    h.p.children(MODEL_NOTES[model]),
    h.p.children(SAME_RESULTS),
  );
