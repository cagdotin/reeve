import { Layer, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, Mount, UiSchema } from "effect/ui";
import { Html, HtmlMount } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { Icon } from "@reeve/ui-next/icon";
import { Settings2 } from "@reeve/ui-next/icons";
import { Menu } from "@reeve/ui-next/menu";
import { OutlineToggles } from "@reeve/ui-next/outline-toggles";
import { ChoiceSelect } from "@reeve/ui-next/select";
import { writeTo } from "#api/book-data";
import { OpenBook } from "#books/components/OpenBook";
import { QueryBody } from "#shell/components/Page";
import { explorationOf, ReportProps, shellProps } from "../exploration.ts";
import type { ReportSpec } from "../exploration.ts";
import { explore } from "../explore.ts";
import { frameOf, liveFrame } from "../frames.ts";
import { nodesThatFit, sankeyInput } from "../inputs.ts";
import { rangeLabel } from "../labels.ts";
import { SankeyReport as SankeyQuery } from "../queries/SankeyReport.ts";
import { reportLayer } from "../report-layer.ts";
import { reportPage } from "../report-page.ts";
import { fromChoices, layerRange, LIMIT_CHOICES, limitShown, toChoices } from "../sankey.ts";
import type { LayerRange } from "../sankey.ts";
import { SankeySettings } from "../settings.ts";
import type { SankeyMeta } from "../settings.ts";
import { FilterButton, Filters, RangePicker } from "./filter-controls.ts";
import { SankeyGraph } from "./graphs/SankeyGraph.ts";
import { Prose, Term } from "./report-parts.ts";
import { ReportShell } from "./ReportShell.ts";

const wholeLayers = (view: "spent" | "budgeted", held: SankeyMeta) => {
  const { from, to } = layerRange(view, { from: held.layerFrom, to: held.layerTo });

  return { layerFrom: from, layerTo: to };
};

export const sankeySpec: ReportSpec<SankeyMeta> = {
  title: "Sankey",
  schema: SankeySettings,
  defaults: () => ({
    timeFrame: liveFrame(),
    mode: "spent",
    topNcategories: 15,
    categorySort: "per-group",
    showPercentages: false,
    groupAccounts: false,
    showTransfers: false,
    ...wholeLayers("spent", {}),
  }),
  held: (definition) =>
    definition.type === "sankey"
      ? {
          ...definition.settings,
          ...wholeLayers(definition.settings.mode ?? "spent", definition.settings),
        }
      : null,
};

const VIEWS = [
  { value: "spent", label: "Spent" },
  { value: "budgeted", label: "Budgeted" },
] as const;

const SORTS = [
  { value: "per-group", label: "Sort per group" },
  { value: "global", label: "Sort all" },
  { value: "budget-order", label: "Sort as budget" },
] as const;

const SankeyMessage = UiSchema.TaggedEnum({
  Changed: { change: SankeySettings },
  Measured: { height: Schema.Finite },
});

type Message = typeof SankeyMessage.Type;

const changed = (change: SankeyMeta) => SankeyMessage.Changed({ change });

const layersChanged = ({ from, to }: LayerRange) => changed({ layerFrom: from, layerTo: to });

const layerControls = (h: Html.H<Message>, settings: SankeyMeta, range: LayerRange) => {
  const { mode: view = "spent" } = settings;
  const from = fromChoices(view, range);
  const to = toChoices(view, range);

  const options = [
    {
      label: "Show as percentages",
      checked: settings.showPercentages === true,
      change: { showPercentages: settings.showPercentages !== true },
    },
    {
      label: "Group accounts",
      checked: settings.groupAccounts === true,
      change: { groupAccounts: settings.groupAccounts !== true },
    },
    {
      label: "Show transfers",
      checked: settings.showTransfers === true,
      change: { showTransfers: settings.showTransfers !== true },
    },
  ];

  return h.div.class("ms-auto flex flex-wrap items-center gap-1.5").children(
    ChoiceSelect(h, {
      key: "from",
      props: {
        label: "From column",
        class: "w-auto min-w-28",
        items: from,
        value: range.from,
      },
      onEmit: {
        Picked: ({ value }) => {
          const picked = from.find((each) => each.value === value);

          return picked === undefined
            ? undefined
            : layersChanged(layerRange(view, { ...range, from: picked.value }, "from"));
        },
      },
    }),
    ChoiceSelect(h, {
      key: "to",
      props: { label: "To column", class: "w-auto min-w-28", items: to, value: range.to },
      onEmit: {
        Picked: ({ value }) => {
          const picked = to.find((each) => each.value === value);

          return picked === undefined
            ? undefined
            : layersChanged(layerRange(view, { ...range, to: picked.value }, "to"));
        },
      },
    }),
    ChoiceSelect(h, {
      key: "limit",
      props: {
        label: "Categories shown",
        class: "w-auto min-w-28",
        items: LIMIT_CHOICES,
        value: limitShown(settings.topNcategories),
      },
      onEmit: { Picked: ({ value }) => changed({ topNcategories: Number(value) }) },
    }),
    ChoiceSelect(h, {
      key: "sort",
      props: {
        label: "Category order",
        class: "w-auto min-w-28",
        items: SORTS,
        value: settings.categorySort ?? "per-group",
      },
      onEmit: {
        Picked: ({ value }) => {
          const picked = SORTS.find((each) => each.value === value);

          return picked === undefined ? undefined : changed({ categorySort: picked.value });
        },
      },
    }),
    Menu(h, {
      key: "options",
      align: "end",
      groups: [
        {
          id: "options",
          items: options.map(({ checked, label }) => ({
            value: label,
            label,
            kind: "check",
            checked,
          })),
        },
      ],
      onPick: (value) => {
        const option = options.find(({ label }) => label === value);

        return option === undefined ? undefined : changed(option.change);
      },
      trigger: (trigger) =>
        trigger({
          element: Button(h, { variant: "outline" }).children(Icon(h, Settings2), "Options"),
        }),
    }),
  );
};

const rangeOf = ({ layerFrom, layerTo, mode = "spent" }: SankeyMeta) =>
  layerRange(mode, { from: layerFrom, to: layerTo });

export const SankeyReport = Html.component({
  name: "SankeyReport",
  props: ReportProps,
  model: Schema.Struct({ height: Schema.Finite }),
  message: SankeyMessage,
  reads: { book: OpenBook },
  queries: {
    report: {
      query: SankeyQuery,
      args: ({ model, props, reads }) => {
        const { settings } = explorationOf(sankeySpec, props);
        const { from, to } = rangeOf(settings);

        return model.height === 0
          ? undefined
          : writeTo(
              reads.book,
              sankeyInput(
                { ...settings, layerFrom: from, layerTo: to },
                nodesThatFit(model.height),
              ),
            );
      },
    },
  },
}).make({
  init: () => ({ height: 0 }),
  update: {
    Changed: ($, { change }) =>
      $.run(explore($.props.route, explorationOf(sankeySpec, $.props), change)),
    Measured: ($, { height }) => $.evolve({ height }),
  },
  view: (h) => {
    const { book } = h.reads;
    const { report } = h.queries;
    const exploration = explorationOf(sankeySpec, h.props);
    const { scope, settings, unnamed } = exploration;
    const { mode: view = "spent" } = settings;
    const range = rangeOf(settings);
    const shown = AsyncResult.getOrElse(report, () => null);

    return ReportShell(h, {
      props: shellProps(h.props, exploration, {
        version: 1,
        type: "sankey",
        settings: unnamed,
        scope: { accounts: scope },
      }),
      onEmit: { Renamed: ({ name }) => changed({ name }) },
      slots: {
        controls: [
          RangePicker(h, { frame: frameOf(settings.timeFrame, liveFrame()), onChange: changed }),
          FilterButton(h, settings, changed),
          OutlineToggles(h, {
            key: "view",
            label: "View",
            items: VIEWS,
            value: view,
            onPick: (mode) => {
              const next = layerRange(mode, range);

              return changed({ mode, layerFrom: next.from, layerTo: next.to });
            },
          }),
          layerControls(h, settings, range),
        ],
        filters: Filters(h, settings, changed),
        body: [
          shown === null
            ? null
            : h.span
                .key("range")
                .class("text-sm text-muted-foreground")
                .children(
                  `${rangeLabel(shown.start, shown.end)} · ${shown.view === "budgeted" ? "Budgeted" : "Spent"}`,
                ),
          h.div
            .key("flow")
            .class("flex h-[36rem] min-h-0 flex-col")
            .onMount(
              HtmlMount.Size().pipe(
                Mount.map(({ height }) => SankeyMessage.Measured({ height: Math.floor(height) })),
              ),
            )
            .children(
              QueryBody(h, report, (data) =>
                SankeyGraph(h, {
                  book,
                  report: data,
                  showPercentages: settings.showPercentages,
                  busy: report.waiting,
                  class: "min-h-0 flex-1",
                }),
              ),
            ),
          Prose(h)
            .key("about")
            .children(
              h.p.children(
                Term(h, "Spent"),
                " follows the range's transactions from payees through income categories and accounts to expense categories. ",
                Term(h, "Budgeted"),
                " follows income through the budget into what each category was given, with money carried in from the month before and left for the month after.",
              ),
              h.p.children(
                'Categories past the limit fold into "Other"; hover it to see them. Opening balances show as "Starting Balances". Transfers between budget accounts are left out unless shown.',
              ),
            ),
        ],
      },
    });
  },
});

export const SankeyPage = reportPage({
  name: "SankeyPage",
  title: sankeySpec.title,
  type: "sankey",
  report: (h, placed) => SankeyReport(h, placed),
}).pipe(Component.provide(Layer.merge(reportLayer, SankeyQuery.layer)));
