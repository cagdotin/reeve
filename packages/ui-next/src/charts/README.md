# Charts

The chart kit of reeve's Effect UI app: SVG drawn through `h`, with no charting library. Import each
file by name, such as `@reeve/ui-next/charts/cartesian`.

## Which piece for which report

| Report or page                                       | Piece                                                                                    |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Net worth, trend                                     | `CartesianChart` with one `area`                                                         |
| Net worth, stacked; Monte Carlo pot balances         | `CartesianChart` with `area` series that share a `stack`                                 |
| Cash flow                                            | `CartesianChart`: two `bar` in one `stack`, one `line`                                   |
| Budget analysis                                      | `CartesianChart`: `bar` or `line` series, and a balance `line`                           |
| Age of money                                         | `CartesianChart`: an `area` with `fill: "fade"`, fixed `ticks`                           |
| Custom report: bar, area, stacked bar, line          | `CartesianChart`                                                                         |
| Custom report: donut                                 | `DonutChart`                                                                             |
| Spending                                             | `CartesianChart`: two `line` series, one `dotted`                                        |
| Balance forecast                                     | `CartesianChart` with `belowZero`, or dashed lines; `LineKey`                            |
| Crossover                                            | `CartesianChart`: solid and dashed `line` series, a slot mark                            |
| Monte Carlo fan                                      | `CartesianChart`: two `range` series and a `line`                                        |
| Monte Carlo depletion histogram; one run's cash flow | `CartesianChart` with `bar` series                                                       |
| Sankey                                               | `SankeyChart`                                                                            |
| Calendar                                             | `CalendarMonth`                                                                          |
| Schedules' charges                                   | `TrendLine`                                                                              |
| Item spending, products, receipts (hidden Purchases) | `RowsChart`, `Sparkline`, `RankedBars`, `BarTrack`, `MonthBars`, `FlowStrip`, `SplitBar` |

Tables, headline figures and Monte Carlo's list of runs are HTML, not charts. Build them in the page.

## Colors

`seriesColor(slot)` from `theme` is a series' color, slot 0 to 7, and `CHROME` holds `ink`, `out`,
`tick`, `grid`, `axis` and `surface`. They are CSS variables, so a chart follows Day and Night by
itself and never asks for the theme. Every piece here defines the variables for what it draws. Your
own HTML outside a piece needs the `CHART_COLORS` class on an element around it.

A series keeps its slot whatever else is shown. `foldSeries` from `fold` folds more than eight series
into seven and "Other".

## CartesianChart

```ts
import { CartesianChart } from "@reeve/ui-next/charts/cartesian";
import { ChartLegend, seriesRows, TooltipCard } from "@reeve/ui-next/charts/parts";
import type { Series } from "@reeve/ui-next/charts/series";
import { CHROME, seriesColor } from "@reeve/ui-next/charts/theme";

const series: readonly Series[] = [
  {
    kind: "bar",
    key: "income",
    label: "Income",
    color: seriesColor(0),
    values: income,
    stack: "flow",
    round: "tip",
    size: 20,
  },
  {
    kind: "bar",
    key: "expenses",
    label: "Expenses",
    color: CHROME.out,
    values: expenses,
    stack: "flow",
    round: "tip",
    size: 20,
  },
  { kind: "line", key: "balance", label: "Balance", color: CHROME.ink, values: balance },
];

h.div.class("grid h-80 grid-rows-[auto_1fr] gap-2").children(
  ChartLegend(h, {
    items: [
      { label: "Income", color: seriesColor(0) },
      { label: "Expenses", color: CHROME.out },
      { label: "Balance", color: CHROME.ink, mark: "line" },
    ],
  }),
  CartesianChart(h, {
    key: "cash-flow",
    label: "Cash flow",
    slots: { labels: points.map((point) => intervalLabel(point.date)) },
    values: { format: compactMoney },
    series,
    marks: [{ at: "value", value: 0, color: CHROME.axis }],
    tooltip: (index) =>
      TooltipCard(h, {
        title: intervalLabel(points[index]?.date ?? ""),
        rows: seriesRows(series, index, (value) => money(book, value)),
      }),
  }),
);
```

The chart fills its box, so give it a height: a `class` such as `h-80`, or a grid row as above. `label`
is its name for a screen reader. `key` must be unique in its parent. `busy` dims it while its data
refreshes.

- `slots`: one label for each place along the bottom, and every series has one value for each.
  `gap` spreads labels further apart (Monte Carlo uses 30). `every: true` names every slot and
  shortens names that would touch. `places` puts slots at numbers, such as days, instead of evenly.
- `values.format` writes the axis labels. `from: "data"` fits the axis to the values instead of
  starting at zero, and a chart with bars starts at zero regardless. `ticks` fixes the axis, `whole`
  keeps ticks to whole numbers, `width` is the room for labels (52).
- `compact: true` is the widget's version: no axes, labels or grid.
- `cursor: "band"` marks the pointed slot with a band instead of a line.
- `margin` defaults to 4 at the top and right, 0 elsewhere.
- `marks`: a line at a value (`stretches` widens the axis to show it) or at a slot, with a `dash` and
  a `label`. `above: true` puts a slot's label over the plot.
- `null` in `values` is a gap. `bridged: true` draws a line across gaps.

| Series  | Options                                                                                                            |
| ------- | ------------------------------------------------------------------------------------------------------------------ |
| `line`  | `width` (2), `dash`, `dotted`, `opacity`, `curve: "linear"`, `dots`, `bridged`, `belowZero` (its color under zero) |
| `area`  | `fill` (opacity, 0.04, or `"fade"`), `width` (2), `stack`                                                          |
| `range` | `low`, `high`, `fill`                                                                                              |
| `bar`   | `stack`, `round` (`"tip"` or `"all"`), `size` or `most` (width), `outlined`, `faded(index)`                        |

Series without a shared `stack` stand side by side. Stacked bars grow up and down from zero; stacked
areas add up in order.

```ts
{ kind: "area", key: "netWorth", label: "Net worth", color: seriesColor(0), values }
{ kind: "area", key: account.id, label: account.name, color: seriesColor(slot), values, stack: "balances", fill: 0.25, width: 1.5 }
{ kind: "range", key: "band80", label: "10th to 90th percentile", color: seriesColor(0), low, high, fill: 0.15 }
{ kind: "bar", key: group.id, label: group.name, color: seriesColor(slot), values, stack: "groups", most: 32, outlined: true }
{ kind: "line", key: "balance", label: "Balance", color: seriesColor(0), belowZero: seriesColor(7), values }
```

### Tooltips and keys

`tooltip(index)` returns what to show for a slot, or `null`. `TooltipCard` takes a title and rows,
`TooltipNote` one sentence. For anything richer, such as Monte Carlo's groups, return your own element
with the `TOOLTIP_CARD` class and `Swatch` from `parts`. `seriesRows(series, index, format, "rect")`
gives square swatches.

The chart shows it for a pointer, a tap, and the keyboard: Tab reaches the chart, Left, Right, Home
and End move, Enter hides and shows, Escape hides. Moves by key are announced.

## DonutChart

```ts
import { DonutChart } from "@reeve/ui-next/charts/donut";

DonutChart(h, {
  key: "by-category",
  label: "Payments by category",
  parts: rows.map((row, slot) => ({ key: row.id, value: row.value, color: seriesColor(slot) })),
  tooltip: (index) => TooltipCard(h, { title: titleOf(index), rows: rowsOf(index) }),
});
```

## SankeyChart

`nodes` and `links` keep the report's order, and a link names its ends by position. `caption` is the
second line under a name. `folded` rows show in the link's tooltip. `compact` is the widget's version,
which has no captions or tooltips.

```ts
import { SankeyChart } from "@reeve/ui-next/charts/sankey";

SankeyChart(h, {
  key: "sankey",
  label: "Money flow",
  class: "h-[32rem]",
  format,
  nodes: report.nodes.map((node) => ({
    name: node.name,
    color: colorOf(node),
    hidden: node.hidden,
    caption: format(node.value),
  })),
  links: report.links.map((link) => ({
    source: link.source,
    target: link.target,
    value: link.value,
    color: link.colorNode === null ? CHROME.tick : colorOf(report.nodes[link.colorNode]),
    folded: link.tooltip.map(({ name, value }) => ({
      key: name,
      label: name,
      text: format(value),
    })),
  })),
});
```

## CalendarMonth

`income` and `expense` on a day are its bars' widths in percent (`incomeSize` and `expenseSize`). With
`onPick`, days of the month are buttons.

```ts
import { CalendarMonth } from "@reeve/ui-next/charts/strips";

CalendarMonth(h, {
  title: longMonth(month.month),
  income: format(month.totalIncome),
  expense: format(month.totalExpense),
  onPick: (day) => CalendarMessage.PickedDay({ day }),
  days: month.days.map((day) => ({
    key: day.date,
    number: String(Number(day.date.slice(8, 10))),
    weekday: weekdayOf(day.date),
    title: `${day.date}: income ${format(day.income)}, expenses ${format(day.expense)}`,
    inMonth: day.inMonth,
    income: day.incomeSize,
    expense: day.expenseSize,
  })),
});
```

## The small ones

```ts
TrendLine(h, { values: amounts, expected, color: CHROME.out, title });
Sparkline(h, prices);
LineKey(h, { color: seriesColor(1), dash: "8 4" });

RankedBars(h, [
  {
    key: "s1",
    label: "Spar",
    value: 8420,
    previous: 6100,
    shown: "84.20",
    active: false,
    onPick: Message.PickedStore({ id: "s1" }),
  },
]);

h.div.style({ height: `${rowsHeight(rows.length)}px` }).children(
  RowsChart(h, {
    key: "items",
    label: "Spending by item",
    class: "h-full",
    rows,
    color: seriesColor(0),
    format: compactMoney,
    tooltip,
  }),
);
```

`TrendLine` and `Sparkline` are in `sparkline`, `LineKey` in `parts`, `RowsChart` in `rows`, and
`RankedBars`, `BarTrack`, `MonthBars`, `SplitBar` and `FlowStrip` in `strips`.

## Tests and the gallery

A browser test finds a chart by its role and label, `getByRole("application", { name: "Cash flow" })`,
and its box by `[data-slot="chart"]`. A compact sankey is a `group`. In a Scene or Play, give the
chart a size with `mounted(WatchChart, ChartReport.Resized({ width: 600, height: 320 }))` from `state`.

The geometry is in `geometry/`, pure and covered by properties. `gallery/` draws every piece from
fixed data. Run it in `apps/web-next`, and add `?dark` for Night:

```sh
npx vite ../../packages/ui-next/src/charts/gallery --config vite.config.ts --port 5660 --strictPort
```
