import { today } from "@reeve/contract/rules";
import type { ReceiptOverview } from "@reeve/contract/catalog";
import type { ReceiptStage } from "@reeve/contract/receipts";
import { Button } from "@reeve/ui-next/button";
import { FlowStrip, MonthBars, RankedBars } from "@reeve/ui-next/charts/strips";
import { CHROME, seriesColor } from "@reeve/ui-next/charts/theme";
import { cn } from "@reeve/ui-next/cn";
import { Icon } from "@reeve/ui-next/icon";
import { Sparkles } from "@reeve/ui-next/icons";
import { HelpCard } from "@reeve/ui-next/preview-card";
import { SegmentedToggle } from "@reeve/ui-next/segmented-toggle";
import { money } from "#books/format";
import { AttentionAlerts } from "#components/attention";
import { InsightCard, InsightEmpty, InsightGrid, InsightPanel } from "#components/insight-card";
import { monthInRange } from "#components/insights";
import { plural } from "#components/plural";
import { StatAllClear, StatButton, StatStrip, StatTile } from "#components/stat-strip";
import {
  isSameCategory,
  monthLabel,
  sameFocus,
  shortMonth,
  spanOf,
  stageIs,
  storesOf,
} from "../list.ts";
import type { ReceiptList } from "../list.ts";
import {
  attentionItems,
  categoryStack,
  coverageShare,
  topCategories,
  topStores,
} from "../overview.ts";
import { pipelineFlow, STEPS } from "../progress.ts";
import type { FlowStage } from "../progress.ts";
import { AutoMatch } from "../services/AutoMatch.ts";
import { ReceiptsPageDefinition, ReceiptsPageMessage } from "./receipts-page.ts";

interface Insights {
  readonly overview: ReceiptOverview;
  readonly list: ReceiptList;
  readonly byMonth: boolean;
}

const Summary = ReceiptsPageDefinition.fragment(
  (h, { list, overview }: Insights, checksPassed: number | null) => {
    const { book } = h.reads;
    const { pipeline, summary, unfinished } = overview;
    const { previous } = summary;
    const format = (amount: number) => money(book, amount);

    return StatStrip(h, checksPassed === null ? "@4xl:grid-cols-4" : "@4xl:grid-cols-5").children(
      StatTile(h, {
        label: "Receipts",
        value: String(summary.receipts),
        change: previous === null ? null : summary.receipts - previous.receipts,
      }),
      StatTile(
        h,
        {
          label: "Spent on them",
          value: format(summary.spent),
          change: previous === null ? null : summary.spent - previous.spent,
          format,
        },
        `What was paid on these receipts, tax and tips included, whether or not a transaction pays them yet. ${summary.refunds > 0 ? `${format(summary.refunds)} of refunds is taken off.` : "Refunds would be taken off."}`,
      ),
      StatTile(
        h,
        {
          label: "Average basket",
          value: format(summary.average),
          change: previous === null ? null : summary.average - previous.average,
          format,
        },
        `What a purchase comes to on average, over ${plural(summary.purchases, "purchase")}. Refunds are left out.`,
      ),
      StatButton(h, {
        label: `${unfinished} still to finish`,
        title:
          "Across the book, whatever the range. Bars: the receipts of each month that are not finished today.",
        active: stageIs(list.focus, "unfinished"),
        disabled: unfinished === 0,
        onPick: ReceiptsPageMessage.ClickedUnfinished(),
        stat: {
          label: "Still to finish",
          value: String(unfinished),
          note:
            unfinished === 0
              ? "None open"
              : `${summary.receipts - pipeline.finished} in this range`,
        },
      }),
      checksPassed === null ? null : StatAllClear(h, checksPassed),
    );
  },
);

const wordsOf = (stage: ReceiptStage) =>
  STEPS.find((step) => step.stage === stage)?.waiting ?? "finished";

const passed = ({ arriving, passing, stage, waiting }: FlowStage) => {
  const step = STEPS.find((each) => each.stage === stage);

  return step === undefined
    ? `${waiting} of ${arriving} have done every step`
    : `${passing} of ${arriving} that came this far are ${step.done.toLowerCase()}`;
};

const Stage = ReceiptsPageDefinition.fragment(
  (h, flow: FlowStage, { active, most }: { active: boolean; most: number }) => {
    const { stage, waiting } = flow;

    return h.button
      .key(stage)
      .class(
        cn(
          "grid min-w-0 gap-0 rounded-md px-1.5 pb-1 text-left outline-none enabled:cursor-pointer enabled:hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring",
          "@xl:pt-15 @max-xl:grid-cols-[2rem_6rem_minmax(0,1fr)] @max-xl:items-center @max-xl:gap-2 @max-xl:py-1",
          active && "bg-accent",
          waiting === 0 && "text-muted-foreground",
        ),
      )
      .attrs({
        type: "button",
        "aria-pressed": `${active}`,
        "aria-label": `${waiting} ${wordsOf(stage)}`,
        title: passed(flow),
      })
      .disabled(waiting === 0 && !active)
      .on("click", ReceiptsPageMessage.ClickedStage({ stage }))
      .children(
        h.span
          .class("text-xl leading-7 font-medium tabular-nums @max-xl:text-right @max-xl:text-base")
          .children(String(waiting)),
        h.span.class("truncate text-xs text-muted-foreground").children(wordsOf(stage)),
        h.span.class("flex h-2 rounded-full bg-muted-foreground/15 @xl:hidden").children(
          h.span.class("rounded-full").style({
            width: `${waiting * (100 / most)}%`,
            backgroundColor: seriesColor(0),
          }),
        ),
      );
  },
);

const Coverage = ReceiptsPageDefinition.fragment((h, coverage: ReceiptOverview["coverage"]) => {
  const { book } = h.reads;
  const share = coverageShare(coverage);

  return share === null
    ? null
    : h.div
        .class(
          "mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 border-t px-1.5 pt-2 text-xs text-muted-foreground",
        )
        .children(
          h.span
            .class("flex h-1.5 w-24 shrink-0 overflow-hidden rounded-full bg-muted-foreground/15")
            .children(
              h.span
                .class("rounded-full")
                .style({ width: `${share}%`, backgroundColor: CHROME.out }),
            ),
          h.span
            .class("tabular-nums")
            .children(
              h.span.class("font-medium text-foreground").children(`${share}%`),
              ` of recorded spending has receipts behind it: ${money(book, coverage.covered)} of ${money(book, coverage.recorded)}`,
            ),
          coverage.unlinked > 0
            ? h.span
                .class("tabular-nums")
                .children(`${money(book, coverage.unlinked)} more on receipts with no payment`)
            : null,
          HelpCard(h, {
            key: "coverage",
            label: "What recorded spending counts",
            title: "Recorded spending",
            align: "start",
            body: [
              "Everything the ledger records on expense categories in the range, by the transaction's day, rent and bills included: most of those will never have a receipt.",
              "Receipts count what their linked payments pay. A receipt with no payment has no transaction to set against it, so it is named apart; it may be cash the ledger never saw.",
            ],
          }),
        );
});

const Pipeline = ReceiptsPageDefinition.fragment((h, { list, overview }: Insights) => {
  const flow = pipelineFlow(overview.pipeline);
  const most = flow[0]?.arriving ?? 0;

  return h.section
    .class(cn("rounded-xl border bg-card p-3"))
    .attr("aria-label", "Receipt pipeline")
    .children(
      h.header
        .class("mb-2 flex min-h-6 flex-wrap items-center justify-between gap-x-3 gap-y-1 px-1.5")
        .children(
          h.h2.class("flex items-center gap-1.5 text-[13px] font-medium").children(
            "Receipt pipeline",
            HelpCard(h, {
              key: "pipeline",
              label: "How the pipeline counts",
              title: "How the pipeline counts",
              align: "start",
              class: "font-normal text-muted-foreground",
              body: [
                "A receipt is finished in four steps: it adds up, a payment is tied to it, every line has a budget category, and its transaction carries the split.",
                "Steps can happen in any order, so each receipt counts once, at the first step it has not done. A receipt with several steps left counts only at the first, so a check below, which asks one thing of every receipt in the book, can count more than a step here.",
              ],
            }),
          ),
          h.span
            .class("flex items-center gap-2 text-xs text-muted-foreground tabular-nums")
            .children(
              `${plural(most, "receipt")} in this range`,
              overview.attention.noPayment > 0
                ? Button(h, { variant: "outline", loading: h.isRunning(AutoMatch) })
                    .attr(
                      "title",
                      "Across the book, links a receipt only to a transaction that is its one exact match, within three days, at the same or a similar payee. It applies nothing unless the setting to apply receipts automatically is on.",
                    )
                    .on("click", ReceiptsPageMessage.ClickedAutoMatch())
                    .children(Icon(h, Sparkles), "Auto-match")
                : null,
            ),
        ),
      most === 0
        ? InsightEmpty(h, "No receipts in this range.")
        : h.div.class("relative grid @xl:grid-cols-5").children(
            FlowStrip(h, flow),
            flow.map((each) => Stage(h, each, { most, active: stageIs(list.focus, each.stage) })),
          ),
      Coverage(h, overview.coverage),
    );
});

const TopStores = ReceiptsPageDefinition.fragment((h, { list, overview }: Insights) => {
  const { book } = h.reads;
  const top = topStores(overview.stores);
  const picked = storesOf(list);

  const recorded = (amount: number) =>
    amount > 0 ? `. The ledger records ${money(book, amount)} here.` : "";

  return InsightCard(h, {
    title: "Top stores",
    aside: "spent, tick is the period before",
    children: [
      top.length === 0
        ? InsightEmpty(h, "Nothing spent in this range.")
        : RankedBars(
            h,
            top.map((store) => {
              const key = store.id ?? "none";

              return {
                key,
                label: store.name,
                value: store.spent,
                previous: Math.max(0, store.previous),
                shown: money(book, store.spent),
                tooltip: `${plural(store.receipts, "receipt")}, ${money(book, store.previous)} the period before${recorded(store.recorded)}`,
                active: picked.length === 1 && picked[0] === key,
                onPick: ReceiptsPageMessage.ClickedStore({ store: store.id }),
              };
            }),
          ),
    ],
  });
});

const ByMonth = ReceiptsPageDefinition.fragment((h, { list, overview }: Insights) => {
  const { book } = h.reads;
  const { legend, months } = categoryStack(overview.months);
  const { since, until } = spanOf(list, today());

  return h.div.class(cn("grid gap-2 px-1.5")).children(
    MonthBars(
      h,
      months.map(({ month, parts, total }) => ({
        key: month,
        label: shortMonth(month),
        spoken: `${monthLabel(month)}, ${money(book, total)}`,
        tooltip: [
          `${monthLabel(month)}: ${money(book, total)}`,
          ...parts.toReversed().map(({ name, spent }) => `${name} ${money(book, spent)}`),
        ],
        parts: parts.map(({ key, slot, spent }) => ({ key, slot, value: spent })),
        dim: !monthInRange(month, since, until),
        active: list.month === month,
        onPick: ReceiptsPageMessage.ClickedMonth({ month }),
      })),
    ),
    h.ul.class("flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground").children(
      legend.map(({ key, name, slot }) =>
        h.li
          .key(key)
          .class("flex items-center gap-1")
          .children(
            h.span
              .class("size-2 rounded-[2px]")
              .attr("aria-hidden", "true")
              .style({ backgroundColor: seriesColor(slot) }),
            name,
          ),
      ),
    ),
  );
});

const InRange = ReceiptsPageDefinition.fragment((h, { list, overview }: Insights) => {
  const { book } = h.reads;
  const top = topCategories(overview.categories);

  return top.length === 0
    ? InsightEmpty(h, "No lines in this range.")
    : RankedBars(
        h,
        top.map(({ id, lines, name, previous, spent }) => ({
          key: id ?? "none",
          label: name,
          value: spent,
          previous: Math.max(0, previous),
          shown: money(book, spent),
          tooltip: `${plural(lines, "line")}, ${money(book, previous)} the period before. Tax and discounts are shared out over the lines.`,
          active: isSameCategory(list.category, { id, name }),
          onPick: ReceiptsPageMessage.ClickedCategory({ category: { id, name } }),
        })),
      );
});

const VIEWS = [
  { value: "range", label: "This range" },
  { value: "months", label: "By month" },
];

const WhereItWent = ReceiptsPageDefinition.fragment((h, insights: Insights) => {
  const { byMonth, overview } = insights;

  return InsightCard(h, {
    title: "Where it went",
    aside: SegmentedToggle(h, {
      key: "where",
      label: "Show",
      items: VIEWS,
      value: byMonth ? "months" : "range",
      onPick: (view) => ReceiptsPageMessage.ToggledMonths({ byMonth: view === "months" }),
    }),
    children: [
      byMonth ? ByMonth(h, insights) : InRange(h, insights),
      !byMonth && overview.unitemized > 0
        ? h.p
            .class("mt-auto px-1.5 pt-1.5 text-xs text-muted-foreground tabular-nums")
            .children(`${money(h.reads.book, overview.unitemized)} is on receipts with no lines`)
        : null,
    ],
  });
});

export const ReceiptInsights = ReceiptsPageDefinition.fragment((h, insights: Insights) => {
  const { list, overview } = insights;
  const items = attentionItems(overview.attention, (amount) => money(h.reads.book, amount));
  const clear = items.every(({ count }) => count === 0);

  return InsightPanel(h).children(
    Summary(h, insights, clear ? items.length : null),
    Pipeline(h, insights),
    AttentionAlerts(h, {
      items,
      isActive: ({ check }) => sameFocus(list.focus, { kind: "check", check }),
      onChoose: ({ check }) => ReceiptsPageMessage.ClickedCheck({ check }),
    }),
    InsightGrid(h, 2).children(TopStores(h, insights), WhereItWent(h, insights)),
  );
});
