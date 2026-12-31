import { layer } from "@effect/vitest";
import { Effect, Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";
import { CartesianChart } from "./cartesian.ts";
import { DonutChart } from "./donut.ts";
import { seriesRows, TooltipCard } from "./parts.ts";
import { SankeyChart } from "./sankey.ts";
import type { Series } from "./series.ts";
import { ChartReport, WatchChart } from "./state.ts";
import { CalendarMonth, RankedBars } from "./strips.ts";

const MONTHS = ["Jan", "Feb", "Mar"];

const SERIES: readonly Series[] = [
  { kind: "bar", key: "in", label: "Income", color: "black", values: [500, 600, 700] },
  { kind: "line", key: "left", label: "Balance", color: "red", values: [40, null, -20] },
];

const Picked = UiSchema.TaggedEnum({ Picked: { what: Schema.String } });

const picked = (what: string) => Picked.Picked({ what });

const SeriesBench = Html.component({
  name: "SeriesBench",
  model: Schema.Struct({}),
  message: Picked,
}).make({
  init: () => ({}),
  update: ($) => $.model,
  view: (h) =>
    CartesianChart(h, {
      key: "chart",
      label: "Cash flow",
      slots: { labels: MONTHS },
      values: { format: String },
      series: SERIES,
      tooltip: (index) =>
        TooltipCard(h, { title: MONTHS[index] ?? "", rows: seriesRows(SERIES, index, String) }),
    }),
});

const FlowBench = Html.component({
  name: "FlowBench",
  model: Schema.Struct({}),
  message: Picked,
}).make({
  init: () => ({}),
  update: ($) => $.model,
  view: (h) =>
    SankeyChart(h, {
      key: "flow",
      label: "Where money went",
      format: (value) => `${value} EUR`,
      nodes: [
        { name: "Salary", color: "black" },
        { name: "Rent", color: "red" },
        { name: "Rounding", color: "red", hidden: true },
      ],
      links: [
        { source: 0, target: 1, value: 90, color: "red" },
        {
          source: 0,
          target: 2,
          value: 10,
          color: "red",
          folded: [{ key: "gifts", label: "Gifts", text: "4 EUR" }],
        },
      ],
    }),
});

const DonutBench = Html.component({
  name: "DonutBench",
  model: Schema.Struct({}),
  message: Picked,
}).make({
  init: () => ({}),
  update: ($) => $.model,
  view: (h) =>
    DonutChart(h, {
      key: "donut",
      label: "By category",
      parts: [
        { key: "a", value: 3, color: "black" },
        { key: "b", value: 1, color: "red" },
      ],
      tooltip: (index) => TooltipCard(h, { title: ["Food", "Fun"][index] ?? "", rows: [] }),
    }),
});

const StripBench = Html.component({
  name: "StripBench",
  model: Schema.Struct({ what: Schema.String }),
  message: Picked,
}).make({
  init: () => ({ what: "" }),
  update: { Picked: ($, { what }) => $.evolve({ what }) },
  view: (h, { what }) =>
    h.div(
      h.output.children(what),
      RankedBars(h, [
        {
          key: "s1",
          label: "Spar",
          value: 9,
          shown: "9.00",
          active: what === "s1",
          onPick: picked("s1"),
        },
      ]),
      CalendarMonth(h, {
        title: "July 2026",
        income: "1.00",
        expense: "2.00",
        onPick: picked,
        days: [
          {
            key: "2026-06-30",
            number: "30",
            weekday: "Tue",
            title: "June 30",
            inMonth: false,
            income: 0,
            expense: 0,
          },
          {
            key: "2026-07-01",
            number: "1",
            weekday: "Wed",
            title: "July 1",
            inMonth: true,
            income: 50,
            expense: 1,
          },
        ],
      }),
    ),
});

const { role } = HtmlLocator;

const SIZE = ChartReport.Resized({ width: 356, height: 200 });

layer(TestHost.layer(), { buildPerTest: true })("the charts", (it) => {
  const chart = role("application", { name: "Cash flow" });

  it.effect("read slot by slot with the arrow keys, from the first to the last", () =>
    Effect.gen(function* keyboard() {
      const play = yield* HtmlPlay.make(SeriesBench, {});

      yield* play.mounted(WatchChart, SIZE);
      yield* play.focus(chart);
      yield* play.expect(Locator.text("500")).toExist();
      yield* play.expect(Locator.text("Balance")).toExist();
      yield* play.press("ArrowRight");
      yield* play.expect(Locator.text("600")).toExist();
      yield* play.expect(Locator.text("Balance")).toBeAbsent();
      yield* play.press("End");
      yield* play.press("ArrowRight");
      yield* play.expect(Locator.text("-20")).toExist();
      yield* play.press("ArrowLeft");
      yield* play.expect(Locator.text("600")).toExist();
      yield* play.press("Home");
      yield* play.press("ArrowLeft");
      yield* play.expect(Locator.text("500")).toExist();
      yield* play.press("Enter");
      yield* play.expect(Locator.text("Income")).toBeAbsent();
    }),
  );

  it.effect("follow the pointer inside the plot and let go outside it", () =>
    Effect.gen(function* pointer() {
      const play = yield* HtmlPlay.make(SeriesBench, {});

      yield* play.mounted(WatchChart, SIZE);
      yield* play.mounted(WatchChart, ChartReport.MovedPointer({ x: 200, y: 60 }));
      yield* play.expect(Locator.text("600")).toExist();
      yield* play.mounted(WatchChart, ChartReport.MovedPointer({ x: 20, y: 60 }));
      yield* play.expect(Locator.text("Income")).toBeAbsent();
      yield* play.mounted(WatchChart, ChartReport.MovedPointer({ x: 340, y: 60 }));
      yield* play.expect(Locator.text("700")).toExist();
      yield* play.mounted(WatchChart, ChartReport.LeftChart());
      yield* play.expect(Locator.text("Income")).toBeAbsent();
    }),
  );

  it.effect("draw nothing before their box has a size", () =>
    Effect.gen(function* unsized() {
      const play = yield* HtmlPlay.make(SeriesBench, {});

      yield* play.expect(chart).toExist();
      yield* play.expect(Locator.text("Jan")).toBeAbsent();
      yield* play.mounted(WatchChart, SIZE);
      yield* play.expect(Locator.text("Jan")).toExist();
    }),
  );

  it.effect("a sankey reads its nodes, then its links, and skips hidden nodes", () =>
    Effect.gen(function* flow() {
      const play = yield* HtmlPlay.make(FlowBench, {});

      yield* play.mounted(WatchChart, SIZE);
      yield* play.focus(role("application", { name: "Where money went" }));
      yield* play.expect(Locator.text("100 EUR")).toExist();
      yield* play.press("ArrowRight");
      yield* play.expect(Locator.text("90 EUR")).toExist();
      yield* play.expect(Locator.text("Rounding")).toBeAbsent();
      yield* play.press("ArrowRight");
      yield* play.expect(Locator.text("Salary - Rent")).toExist();
      yield* play.press("ArrowRight");
      yield* play.expect(Locator.text("Salary - Rounding")).toExist();
      yield* play.expect(Locator.text("Gifts")).toExist();
    }),
  );

  it.effect("a donut names the part under the pointer, and none in its hole", () =>
    Effect.gen(function* donut() {
      const play = yield* HtmlPlay.make(DonutBench, {});

      yield* play.mounted(WatchChart, ChartReport.Resized({ width: 210, height: 210 }));
      yield* play.mounted(WatchChart, ChartReport.MovedPointer({ x: 105, y: 30 }));
      yield* play.expect(Locator.text("Food")).toExist();
      yield* play.mounted(WatchChart, ChartReport.MovedPointer({ x: 105, y: 105 }));
      yield* play.expect(Locator.text("Food")).toBeAbsent();
      yield* play.mounted(WatchChart, ChartReport.MovedPointer({ x: 158, y: 158 }));
      yield* play.expect(Locator.text("Fun")).toExist();
    }),
  );

  it.effect("ranked bars and calendar days are buttons that report the pick", () =>
    Effect.gen(function* strips() {
      const play = yield* HtmlPlay.make(StripBench, {});
      const bar = role("button", { name: "Spar, 9.00" });

      yield* play.expect(bar).toHaveAttribute("aria-pressed", "false");
      yield* play.click(bar);
      yield* play.expect(bar).toHaveAttribute("aria-pressed", "true");
      yield* play.click(role("button", { name: "1" }));
      yield* play.expect(role("status")).toHaveText("2026-07-01");
      yield* play.expect(role("button", { name: "30" })).toBeAbsent();
    }),
  );
});
