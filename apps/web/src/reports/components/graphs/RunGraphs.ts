import type { Book } from "@reeve/contract";
import type { MonteCarloReport } from "@reeve/contract/catalog";
import type { Html } from "effect/ui/html";
import { CartesianChart } from "@reeve/ui/charts/cartesian";
import { Swatch, TOOLTIP_CARD, TooltipNote } from "@reeve/ui/charts/parts";
import { CHROME, seriesColor } from "@reeve/ui/charts/theme";
import { cn } from "@reeve/ui/cn";
import { money } from "#books/format";
import type { Plan } from "../../monte-carlo/plan.ts";
import { runCashflow, runPotBalances, yearGroups } from "../../monte-carlo/run-charts.ts";
import type { FlowGroup, FlowSeries, RunYear } from "../../monte-carlo/run-charts.ts";
import type { RunRow } from "../../monte-carlo/run-detail.ts";
import { inFull, MONEY_AXIS } from "./look.ts";

const MARGIN = { top: 8, right: 8 };

const LABEL_GAP = 30;

const DEPLETION_SLOT = 7;

interface DepletionGraphOptions {
  readonly histogram: MonteCarloReport["depletionHistogram"];
  readonly startAge: number;
  readonly median: number | null;
  readonly runs: number;
}

export const DepletionGraph = <M>(
  h: Html.H<M>,
  { histogram, median, runs, startAge }: DepletionGraphOptions,
) => {
  const ages = histogram.map(({ year }) => startAge + year - 1);
  const slot = histogram.findIndex(({ year }) => year === median);
  return CartesianChart(h, {
    key: "depletion",
    label: "When the pot ran out",
    class: "h-52",
    slots: { labels: ages.map(String) },
    values: { format: String, whole: true, width: 40 },
    margin: MARGIN,
    series: [
      {
        kind: "bar",
        key: "count",
        label: "Scenarios",
        color: seriesColor(DEPLETION_SLOT),
        values: histogram.map(({ count }) => count),
      },
    ],
    marks: slot === -1 ? [] : [{ at: "slot", slot, color: CHROME.tick, dash: "4 4" }],
    cursor: "band",
    tooltip: (index) =>
      TooltipNote(
        h,
        `${histogram[index]?.count ?? 0} of ${runs} scenarios ran out of money at age ${ages[index] ?? startAge}`,
      ),
  });
};

const Legend = <M>(h: Html.H<M>, heading: string, series: readonly FlowSeries[]) =>
  series.length === 0
    ? null
    : h.div
        .key(heading)
        .class("grid gap-1 text-xs")
        .children(
          h.span.class("font-medium text-muted-foreground").children(heading),
          h.div
            .class("flex flex-wrap gap-x-4 gap-y-1")
            .children(
              series.map(({ color, key, label }) =>
                h.span
                  .key(key)
                  .class("flex items-center gap-1.5")
                  .children(Swatch(h, { color }), label),
              ),
            ),
        );

interface YearTipOptions {
  readonly book: Book;
  readonly year: RunYear | undefined;
  readonly groups: readonly FlowGroup[];
  readonly at: number;
  readonly depleted: string;
  readonly zeros: boolean;
}

const YearTip = <M>(h: Html.H<M>, options: YearTipOptions) => {
  const { at, book, depleted, groups, year, zeros } = options;
  if (year === undefined) {
    return null;
  }
  const sections = yearGroups(groups, at, { zeros }).map(
    ({ heading, key, listed, members, total }) => {
      const [first] = members;
      return h.div
        .key(key)
        .class("grid gap-0.5")
        .children(
          h.div
            .class("flex items-center justify-between gap-5 font-medium")
            .children(
              h.span
                .class("flex items-center gap-1.5")
                .children(
                  listed || first === undefined ? null : Swatch(h, { color: first.color }),
                  heading,
                ),
              h.span.class("tabular-nums").children(money(book, total)),
            ),
          listed
            ? members.map((member) =>
                h.div
                  .key(member.key)
                  .class("flex items-center justify-between gap-5 ps-4")
                  .children(
                    h.span
                      .class("flex items-center gap-1.5 text-muted-foreground")
                      .children(Swatch(h, { color: member.color }), member.label),
                    h.span.class("tabular-nums").children(money(book, member.value)),
                  ),
              )
            : null,
        );
    },
  );

  return h.div
    .class(cn(TOOLTIP_CARD, "min-w-52"))
    .children(
      h.div.class("mb-1 font-medium").children(`Age ${year.age}`),
      year.afterDepletion
        ? h.p.class("mb-1 max-w-56 text-destructive-foreground").children(depleted)
        : null,
      year.unspentIncome > 0
        ? h.p
            .class("mb-1 max-w-56 text-muted-foreground")
            .children(`Unspent income: ${money(book, year.unspentIncome)} - it leaves the plan.`)
        : null,
      h.div.class("grid gap-0.5").children(sections),
    );
};

interface RunGraphOptions {
  readonly book: Book;
  readonly rows: readonly RunRow[];
  readonly plan: Plan;
}

export const CashflowGraph = <M>(h: Html.H<M>, { book, plan, rows }: RunGraphOptions) => {
  const { groups, inflow, outflow, unfunded, years } = runCashflow(rows, plan);
  return h.div.key("cashflow").children(
    CartesianChart(h, {
      key: "cashflow",
      label: "Cashflow",
      class: "h-80",
      slots: { labels: years.map(({ age }) => String(age)), gap: LABEL_GAP },
      values: { ...MONEY_AXIS, spoken: inFull(book) },
      margin: MARGIN,
      series: [...inflow, ...outflow].map((series) => ({
        ...series,
        kind: "bar" as const,
        stack: "flow",
        most: 50,
        faded: (index: number) => unfunded.has(series.key) && years[index]?.afterDepletion === true,
      })),
      marks: [{ at: "value", value: 0, color: CHROME.axis }],
      cursor: "band",
      tooltip: (at) =>
        YearTip(h, {
          book,
          at,
          groups,
          year: years[at],
          depleted: "The pots had already run out - this spending went unfunded.",
          zeros: false,
        }),
    }),
    h.div
      .class("mt-3 flex flex-wrap gap-x-10 gap-y-3")
      .children(Legend(h, "Money in", inflow), Legend(h, "Money out", outflow)),
  );
};

export const PotBalancesGraph = <M>(h: Html.H<M>, { book, plan, rows }: RunGraphOptions) => {
  const { groups, series, years } = runPotBalances(rows, plan);
  return h.div.key("pots").children(
    CartesianChart(h, {
      key: "pots",
      label: "Pot balances",
      class: "h-80",
      slots: { labels: years.map(({ age }) => String(age)), gap: LABEL_GAP },
      values: { ...MONEY_AXIS, spoken: inFull(book) },
      margin: MARGIN,
      series: series.map((pot) => ({
        ...pot,
        kind: "area" as const,
        stack: "pots",
        fill: 0.35,
        width: 1,
      })),
      tooltip: (at) =>
        YearTip(h, {
          book,
          at,
          groups,
          year: years[at],
          depleted: "The pots had run out by this year.",
          zeros: true,
        }),
    }),
    h.div.class("mt-3").children(Legend(h, "Pots", series)),
  );
};
