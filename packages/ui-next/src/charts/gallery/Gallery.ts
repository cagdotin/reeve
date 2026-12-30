import { Schema } from "effect";
import type { View } from "effect/ui";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { CartesianChart } from "../cartesian.ts";
import type { CartesianOptions } from "../cartesian.ts";
import { DonutChart } from "../donut.ts";
import { ChartLegend, LineKey, seriesRows, TooltipCard, TooltipNote } from "../parts.ts";
import type { LegendItem } from "../parts.ts";
import { RowsChart, rowsHeight } from "../rows.ts";
import { SankeyChart } from "../sankey.ts";
import type { BarSeries, Series } from "../series.ts";
import { Sparkline, TrendLine } from "../sparkline.ts";
import { CalendarMonth, FlowStrip, MonthBars, RankedBars, SplitBar } from "../strips.ts";
import { CHROME, seriesColor } from "../theme.ts";
import {
  ACCOUNTS,
  ADJUSTED,
  AGES,
  BALANCE,
  bandAt,
  BEST_PRICE,
  BUDGETED,
  CALENDAR,
  CHARGES,
  CROSSOVER_AT,
  CROSSOVER_EXPENSES,
  CROSSOVER_INCOME,
  CROSSOVER_MONTHS,
  DEPLETIONS,
  EXPENSES,
  FLOW_LINKS,
  FLOW_NODES,
  FOLDED,
  FORECAST,
  FORECAST_DAYS,
  FORECAST_OTHER,
  FORTY_MONTHS,
  GROUPS,
  INCOME,
  LAST_ACTUAL,
  LONG_BALANCE,
  LONG_DAYS,
  MONTHS,
  NET_WORTH,
  PLAN_FLOWS,
  PLAN_POTS,
  PLAN_SPENDING,
  PLAN_YEARS,
  PRICE_DAYS,
  PRICES,
  PRODUCTS,
  SPARK,
  SPENDING_BEFORE,
  SPENDING_DAYS,
  SPENDING_NOW,
  SPENT,
  START_AGE,
  STEPS,
  STORES,
} from "./data.ts";
import { dateLabel, money, shortMoney } from "./format.ts";

const GalleryMessage = UiSchema.TaggedEnum({ Picked: { what: Schema.String } });

type Message = typeof GalleryMessage.Type;

type H = Html.H<Message>;

type Given = Pick<CartesianOptions<Message, never>, "slots" | "series"> &
  Partial<CartesianOptions<Message, never>>;

const MONEY = { format: shortMoney };

const months = { labels: MONTHS.map(dateLabel) };

const ages = { labels: PLAN_YEARS.map((year) => String(START_AGE + year)) };

const chart =
  (h: H, key: string) =>
  ({ slots, series, ...rest }: Given, mark: "line" | "rect" = "line") =>
    CartesianChart(h, {
      key,
      label: key,
      class: "h-80",
      values: MONEY,
      slots,
      series,
      tooltip: (index) =>
        TooltipCard(h, {
          title: slots.labels[index] ?? "",
          rows: seriesRows(series, index, money, mark),
        }),
      ...rest,
    });

const legend = (series: readonly Series[], mark: LegendItem["mark"] = "rect") =>
  series.map(({ label, color }): LegendItem => ({
    label,
    color,
    mark,
  }));

const withLegend = <C extends View.Content<Message>>(
  h: H,
  items: readonly LegendItem[],
  content: C,
) =>
  h.div.class("grid h-80 grid-rows-[auto_1fr] gap-2").children(ChartLegend(h, { items }), content);

const flows: readonly Series[] = [
  {
    kind: "bar",
    key: "income",
    label: "Income",
    color: seriesColor(0),
    values: INCOME,
    stack: "flow",
    round: "tip",
    size: 20,
  },
  {
    kind: "bar",
    key: "expenses",
    label: "Expenses",
    color: CHROME.out,
    values: EXPENSES,
    stack: "flow",
    round: "tip",
    size: 20,
  },
  { kind: "line", key: "balance", label: "Balance", color: CHROME.ink, values: BALANCE },
];

const budget = [
  { key: "budgeted", label: "Budgeted", color: seriesColor(0), values: BUDGETED },
  { key: "spent", label: "Spent", color: CHROME.out, values: SPENT },
  { key: "adjusted", label: "Overspending adjustment", color: seriesColor(1), values: ADJUSTED },
];

const zero = { at: "value", value: 0, color: CHROME.axis } as const;

const NetWorth = (h: H) =>
  chart(
    h,
    "net-worth",
  )({
    slots: months,
    series: [
      {
        kind: "area",
        key: "netWorth",
        label: "Net worth",
        color: seriesColor(0),
        values: NET_WORTH,
      },
    ],
  });

const NetWorthStacked = (h: H) => {
  const series = ACCOUNTS.map(({ id, name, balances }, slot): Series => ({
    kind: "area",
    key: id,
    label: name,
    color: seriesColor(slot),
    values: balances,
    stack: "balances",
    fill: 0.25,
    width: 1.5,
  }));

  return withLegend(
    h,
    legend(series),
    chart(h, "net-worth-stacked")({ slots: months, series, class: "" }),
  );
};

const LongBalance = (h: H) =>
  chart(
    h,
    "long-balance",
  )({
    slots: { labels: LONG_DAYS.map(dateLabel) },
    series: [
      {
        kind: "area",
        key: "netWorth",
        label: "Net worth",
        color: seriesColor(0),
        values: LONG_BALANCE,
      },
    ],
  });

const CashFlow = (h: H) =>
  withLegend(
    h,
    [...legend(flows.slice(0, 2)), { label: "Balance", color: CHROME.ink, mark: "line" }],
    chart(h, "cash-flow")({ slots: months, series: flows, marks: [zero], class: "" }),
  );

const CashFlowCompact = (h: H) =>
  chart(
    h,
    "cash-flow-compact",
  )({
    slots: months,
    series: flows.map((each) => (each.kind === "bar" ? { ...each, size: 10 } : each)),
    marks: [zero],
    compact: true,
    class: "h-32",
  });

const balanceLine = {
  kind: "line",
  key: "balance",
  label: "Balance",
  color: CHROME.ink,
  values: BALANCE,
} as const;

const BudgetBars = (h: H) =>
  chart(h, "budget-bars")(
    {
      slots: months,
      series: [
        ...budget.map((each): Series => ({ kind: "bar", round: "all", most: 18, ...each })),
        balanceLine,
      ],
      marks: [zero],
    },
    "rect",
  );

const BudgetLines = (h: H) =>
  chart(
    h,
    "budget-lines",
  )({
    slots: months,
    series: [...budget.map((each): Series => ({ kind: "line", ...each })), balanceLine],
    marks: [zero],
  });

const AgeOfMoney = (h: H) =>
  chart(
    h,
    "age-of-money",
  )({
    slots: months,
    values: { format: (value) => `${value}d`, width: 40, ticks: [0, 10, 20, 30, 40, 50] },
    margin: { top: 8 },
    series: [
      {
        kind: "area",
        key: "age",
        label: "Age",
        color: seriesColor(0),
        values: AGES,
        fill: "fade",
      },
    ],
    marks: [{ at: "value", value: 30, color: seriesColor(2), dash: "5 5", label: "30 days" }],
    tooltip: (index) => TooltipNote(h, `${AGES[index] ?? 0} days`),
  });

const CustomBars = (h: H) =>
  chart(h, "custom-bars")(
    {
      slots: { labels: GROUPS.map((group) => group.name), every: true },
      series: [
        {
          kind: "bar",
          key: "value",
          label: "Payment",
          color: CHROME.out,
          values: GROUPS.map((group) => group.total),
          round: "tip",
          most: 24,
        },
      ],
      marks: [zero],
      cursor: "band",
    },
    "rect",
  );

const CustomDonut = (h: H) => {
  const total = GROUPS.reduce((all, group) => all + group.total, 0);

  return withLegend(
    h,
    GROUPS.map(({ name }, slot) => ({ label: name, color: seriesColor(slot) })),
    DonutChart(h, {
      key: "custom-donut",
      label: "custom-donut",
      parts: GROUPS.map((group, slot) => ({
        key: group.id,
        value: group.total,
        color: seriesColor(slot),
      })),
      tooltip: (index) => {
        const group = GROUPS[index];

        return group === undefined
          ? null
          : TooltipCard(h, {
              title: `${group.name} · ${Math.round((group.total / total) * 1000) / 10}%`,
              rows: [{ key: "value", label: "Payment", text: money(group.total) }],
            });
      },
    }),
  );
};

const stacked = (values: (group: (typeof GROUPS)[number]) => readonly number[]) =>
  GROUPS.map((group, slot): BarSeries => ({
    kind: "bar",
    key: group.id,
    label: group.name,
    color: seriesColor(slot),
    values: values(group),
    stack: "groups",
    most: 32,
    outlined: true,
  }));

const CustomStacked = (h: H) =>
  chart(h, "custom-stacked")(
    { slots: months, series: stacked((group) => group.months), cursor: "band" },
    "rect",
  );

const FortyMonths = (h: H) =>
  chart(h, "forty-months")(
    {
      slots: { labels: FORTY_MONTHS.map(dateLabel) },
      series: stacked((group) =>
        FORTY_MONTHS.map((_, index) => group.months[index % group.months.length] ?? 0),
      ),
      cursor: "band",
    },
    "rect",
  );

const CustomLines = (h: H) =>
  chart(
    h,
    "custom-lines",
  )({
    slots: months,
    series: GROUPS.map((group, slot) => ({
      kind: "line",
      key: group.id,
      label: group.name,
      color: seriesColor(slot),
      values: group.months,
    })),
  });

const Spending = (h: H) =>
  chart(
    h,
    "spending",
  )({
    slots: { labels: SPENDING_DAYS.map(String) },
    series: [
      {
        kind: "line",
        key: "other",
        label: "Before",
        color: seriesColor(1),
        values: SPENDING_BEFORE,
        width: 1.5,
        dotted: true,
      },
      {
        kind: "line",
        key: "compare",
        label: "Now",
        color: seriesColor(0),
        values: SPENDING_NOW,
        width: 1.5,
      },
    ],
  });

const Forecast = (h: H) =>
  chart(
    h,
    "forecast",
  )({
    slots: { labels: FORECAST_DAYS.map(dateLabel) },
    values: { ...MONEY, from: "data" },
    margin: { top: 22, right: 8 },
    series: [
      {
        kind: "line",
        key: "balance",
        label: "Balance",
        color: seriesColor(0),
        belowZero: seriesColor(7),
        values: FORECAST,
      },
    ],
    marks: [
      zero,
      { at: "slot", slot: 9, color: CHROME.tick, dash: "4 4", label: "Today", above: true },
    ],
  });

const ForecastLines = (h: H) =>
  chart(
    h,
    "forecast-lines",
  )({
    slots: { labels: FORECAST_DAYS.map(dateLabel) },
    values: { ...MONEY, from: "data" },
    margin: { top: 22, right: 8 },
    series: [
      { kind: "line", key: "l1", label: "Plan", color: seriesColor(0), values: FORECAST },
      {
        kind: "line",
        key: "l2",
        label: "Careful",
        color: seriesColor(1),
        values: FORECAST_OTHER,
        dash: "8 4",
      },
    ],
    marks: [zero],
  });

const until = (values: readonly number[]) =>
  values.map((value, index) => (index <= LAST_ACTUAL ? value : null));

const after = (values: readonly number[]) =>
  values.map((value, index) => (index >= LAST_ACTUAL ? value : null));

const Crossover = (h: H) =>
  chart(
    h,
    "crossover",
  )({
    slots: { labels: CROSSOVER_MONTHS.map(dateLabel) },
    series: [
      {
        kind: "line",
        key: "income",
        label: "Investment income",
        color: seriesColor(0),
        values: until(CROSSOVER_INCOME),
      },
      {
        kind: "line",
        key: "expenses",
        label: "Expenses",
        color: CHROME.out,
        values: until(CROSSOVER_EXPENSES),
      },
      {
        kind: "line",
        key: "incomeProjected",
        label: "Projected income",
        color: seriesColor(0),
        values: after(CROSSOVER_INCOME),
        dash: "5 4",
      },
      {
        kind: "line",
        key: "expensesProjected",
        label: "Projected expenses",
        color: CHROME.out,
        values: after(CROSSOVER_EXPENSES),
        dash: "5 4",
      },
    ],
    marks: [{ at: "slot", slot: CROSSOVER_AT, color: CHROME.tick, label: "Crossover" }],
  });

const percentile = (spread: number) => PLAN_YEARS.map((year) => bandAt(year, spread));

const Fan = (h: H) =>
  chart(
    h,
    "plan-fan",
  )({
    class: "h-96",
    slots: ages,
    margin: { top: 8, right: 8 },
    series: [
      {
        kind: "range",
        key: "band80",
        label: "10th to 90th percentile",
        color: seriesColor(0),
        low: percentile(-0.4),
        high: percentile(0.5),
        fill: 0.15,
      },
      {
        kind: "range",
        key: "band50",
        label: "25th to 75th percentile",
        color: seriesColor(0),
        low: percentile(-0.2),
        high: percentile(0.25),
        fill: 0.3,
      },
      {
        kind: "line",
        key: "p50",
        label: "Median",
        color: seriesColor(0),
        values: percentile(0),
      },
    ],
  });

const Depletion = (h: H) =>
  chart(
    h,
    "plan-histogram",
  )({
    class: "h-52",
    slots: { labels: ages.labels.slice(0, -1) },
    values: { format: String, whole: true, width: 40 },
    margin: { top: 8, right: 8 },
    series: [
      { kind: "bar", key: "count", label: "Runs", color: seriesColor(7), values: DEPLETIONS },
    ],
    marks: [{ at: "slot", slot: 20, color: CHROME.tick, dash: "4 4" }],
    cursor: "band",
    tooltip: (index) =>
      TooltipNote(
        h,
        `${DEPLETIONS[index] ?? 0} of 500 scenarios ran out of money at age ${START_AGE + index}`,
      ),
  });

const PlanFlows = (h: H) =>
  chart(
    h,
    "plan-flows",
  )({
    slots: { ...ages, gap: 30 },
    margin: { top: 8, right: 8 },
    series: [
      ...PLAN_FLOWS.map((flow): Series => ({
        kind: "bar",
        key: flow.key,
        label: flow.label,
        color: seriesColor(flow.color),
        values: flow.values,
        stack: "flow",
        most: 50,
      })),
      {
        kind: "bar",
        key: "phase0",
        label: "Spending",
        color: seriesColor(6),
        values: PLAN_SPENDING,
        stack: "flow",
        most: 50,
        faded: (index) => index > 24,
      },
    ],
    marks: [zero],
  });

const PlanPots = (h: H) =>
  chart(
    h,
    "plan-pots",
  )({
    slots: { ...ages, gap: 30 },
    margin: { top: 8, right: 8 },
    series: PLAN_POTS.map((pot, slot) => ({
      kind: "area",
      key: pot.key,
      label: pot.label,
      color: seriesColor(slot),
      values: pot.values,
      stack: "pots",
      fill: 0.35,
      width: 1,
    })),
  });

const TONES = {
  primary: () => seriesColor(0),
  positive: () => seriesColor(2),
  negative: () => CHROME.out,
  neutral: () => CHROME.tick,
  series: (key: string) => seriesColor(Number.parseInt(key, 16) % 8),
};

const flowColor = (index: number) => {
  const node = FLOW_NODES[index];

  return node === undefined ? CHROME.tick : TONES[node.tone](node.key);
};

const Flow = (h: H, compact: boolean) => {
  const key = compact ? "sankey-compact" : "sankey";

  return SankeyChart(h, {
    key,
    label: key,
    class: compact ? "h-48" : "h-128",
    compact,
    format: money,
    nodes: FLOW_NODES.map(({ name }, index) => {
      const arriving = FLOW_LINKS.filter((link) => link.target === index);
      const leaving = FLOW_LINKS.filter((link) => link.source === index);
      const total = (links: typeof arriving) => links.reduce((all, link) => all + link.value, 0);

      return {
        name,
        color: flowColor(index),
        caption: money(Math.max(total(arriving), total(leaving))),
      };
    }),
    links: FLOW_LINKS.map(({ source, target, value, from }) => ({
      source,
      target,
      value,
      color: flowColor(from),
      folded:
        target === 7
          ? FOLDED.map(({ name, value: part }) => ({ key: name, label: name, text: money(part) }))
          : [],
    })),
  });
};

const Items = (h: H) =>
  h.div.style({ height: `${rowsHeight(PRODUCTS.length)}px` }).children(
    RowsChart(h, {
      key: "items",
      label: "items",
      class: "h-full",
      rows: PRODUCTS,
      color: seriesColor(0),
      format: shortMoney,
      tooltip: (index) =>
        TooltipCard(h, {
          title: PRODUCTS[index]?.label ?? "",
          rows: [
            {
              key: "amount",
              label: "Spent",
              text: money(PRODUCTS[index]?.value ?? 0),
              color: seriesColor(0),
              mark: "rect",
            },
          ],
        }),
    }),
  );

const PriceHistory = (h: H) =>
  chart(
    h,
    "prices",
  )({
    slots: {
      labels: PRICE_DAYS.map(dateLabel),
      places: PRICE_DAYS.map((day) => Date.parse(day)),
    },
    values: { format: money, from: "data" },
    margin: { top: 8, right: 8 },
    series: PRICES.map((store, slot) => ({
      kind: "line",
      key: store.key,
      label: store.name,
      color: seriesColor(slot),
      values: store.values,
      curve: "linear",
      bridged: true,
      width: slot === 1 ? 2.25 : 1.25,
      opacity: slot === 1 ? 1 : 0.55,
      dots: slot === 1 ? 2.5 : 1.75,
    })),
    marks: [
      {
        at: "value",
        value: BEST_PRICE,
        color: CHROME.ink,
        dash: "4 4",
        opacity: 0.45,
        stretches: true,
      },
    ],
  });

const picked = (what: string) => GalleryMessage.Picked({ what });

const Ranked = (h: H, chosen: string) =>
  RankedBars(
    h,
    STORES.map((store) => ({
      ...store,
      shown: money(store.value),
      tooltip: `${money(store.previous)} the period before`,
      active: chosen === store.key,
      onPick: picked(store.key),
    })),
  );

const ByMonth = (h: H, chosen: string) =>
  MonthBars(
    h,
    MONTHS.map((month, index) => ({
      key: month,
      label: dateLabel(month).slice(0, 3),
      spoken: dateLabel(month),
      tooltip: dateLabel(month),
      dim: index < 4,
      active: chosen === month,
      onPick: picked(month),
      parts: GROUPS.map((group, slot) => ({
        key: group.id,
        slot,
        value: group.months[index] ?? 0,
      })),
    })),
  );

const Month = (h: H, compact: boolean) => {
  const most = Math.max(...CALENDAR.map((day) => Math.max(day.income, day.expense)));

  return CalendarMonth(h, {
    title: compact ? "Jul 26" : "July 2026",
    income: money(780_000),
    expense: money(412_300),
    compact,
    days: CALENDAR.map((day, index) => ({
      key: day.date,
      number: String(Number(day.date.slice(-2))),
      weekday:
        ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][index % 7]?.slice(0, compact ? 1 : 3) ??
        "",
      title: day.date,
      inMonth: day.inMonth,
      income: (day.income / most) * 100,
      expense: (day.expense / most) * 100,
    })),
    ...(!compact && { onPick: picked }),
  });
};

const Small = (h: H) =>
  h.div.class("grid gap-4").children(
    Sparkline(h, SPARK),
    LineKey(h, { color: seriesColor(1), dash: "8 4" }),
    h.div.class("w-24").children(
      TrendLine(h, {
        values: CHARGES.map(Math.abs),
        expected: 1499,
        color: CHROME.out,
        title: "Charges",
      }),
    ),
    SplitBar(
      h,
      GROUPS.map((group, slot) => ({ key: group.id, value: group.total, slot })),
    ),
    h.div.class("relative h-14").children(FlowStrip(h, STEPS)),
  );

const drawings = (h: H, chosen: string) => [
  { name: "net-worth", drawn: NetWorth(h) },
  { name: "net-worth-stacked", drawn: NetWorthStacked(h) },
  { name: "long-balance", drawn: LongBalance(h) },
  { name: "cash-flow", drawn: CashFlow(h) },
  { name: "cash-flow-compact", drawn: CashFlowCompact(h) },
  { name: "budget-bars", drawn: BudgetBars(h) },
  { name: "budget-lines", drawn: BudgetLines(h) },
  { name: "age-of-money", drawn: AgeOfMoney(h) },
  { name: "custom-bars", drawn: CustomBars(h) },
  { name: "custom-donut", drawn: CustomDonut(h) },
  { name: "custom-stacked", drawn: CustomStacked(h) },
  { name: "forty-months", drawn: FortyMonths(h) },
  { name: "custom-lines", drawn: CustomLines(h) },
  { name: "spending", drawn: Spending(h) },
  { name: "forecast", drawn: Forecast(h) },
  { name: "forecast-lines", drawn: ForecastLines(h) },
  { name: "crossover", drawn: Crossover(h) },
  { name: "plan-fan", drawn: Fan(h) },
  { name: "plan-histogram", drawn: Depletion(h) },
  { name: "plan-flows", drawn: PlanFlows(h) },
  { name: "plan-pots", drawn: PlanPots(h) },
  { name: "sankey", drawn: Flow(h, false) },
  { name: "sankey-compact", drawn: Flow(h, true) },
  { name: "items", drawn: Items(h) },
  { name: "prices", drawn: PriceHistory(h) },
  { name: "ranked", drawn: Ranked(h, chosen) },
  { name: "months", drawn: ByMonth(h, chosen) },
  { name: "calendar", drawn: Month(h, false) },
  { name: "calendar-compact", drawn: Month(h, true) },
  { name: "small", drawn: Small(h) },
];

export const Gallery = Html.component({
  name: "Gallery",
  model: Schema.Struct({ chosen: Schema.String }),
  message: GalleryMessage,
}).make({
  init: () => ({ chosen: "" }),
  update: { Picked: ($, { what }) => $.evolve({ chosen: what }) },
  view: (h, { chosen }) =>
    h.main.class("mx-auto grid max-w-3xl gap-8 bg-background p-4 text-foreground").children(
      drawings(h, chosen).map(({ name, drawn }) =>
        h.section
          .key(name)
          .class("min-w-0")
          .attrs({ "aria-label": `${name} example`, "data-chart": name })
          .children(h.h2.class("mb-2 text-xs text-muted-foreground").children(name), drawn),
      ),
    ),
});
