import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Mount, UiSchema } from "effect/ui";
import { Html, HtmlMount } from "effect/ui/html";
import { OutlineToggles } from "@reeve/ui/toggle-group";
import { writeTo } from "#api/book-data";
import { SankeyReport as SankeyQuery } from "#api/operations";
import { OpenBook } from "#books/components/OpenBook";
import { QueryBody } from "#shell/components/Page";
import { ReportProps, definitionOf, explorationOf, shellProps } from "../exploration.ts";
import type { ReportSpec } from "../exploration.ts";
import { exploring } from "../explore.ts";
import { frameOf, liveFrame } from "../frames.ts";
import { nodesThatFit, sankeyInput } from "../inputs.ts";
import { rangeLabel } from "../labels.ts";
import { reportPage } from "../report-page.ts";
import { fromChoices, layerRange, LIMIT_CHOICES, limitShown, toChoices } from "../sankey.ts";
import type { LayerRange } from "../sankey.ts";
import { SankeySettings } from "../settings.ts";
import type { SankeyMeta } from "../settings.ts";
import { pickFrom } from "./pick-from.ts";
import { FilterButton, Filters, OptionsMenu, RangePicker } from "./filter-controls.ts";
import { SankeyGraph } from "./graphs/SankeyGraph.ts";
import { Prose, Term } from "./report-parts.ts";
import { ReportShell } from "./ReportShell.ts";

const wholeLayers = (view: "spent" | "budgeted", held: SankeyMeta) => {
  const { from, to } = layerRange(view, { from: held.layerFrom, to: held.layerTo });
  return { layerFrom: from, layerTo: to };
};

const sankeySpec: ReportSpec<SankeyMeta> = {
  title: "Sankey",
  type: "sankey",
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
    pickFrom(h, {
      key: "from",
      label: "From column",
      items: from,
      value: range.from,
      onPick: (picked) => layersChanged(layerRange(view, { ...range, from: picked }, "from")),
    }),
    pickFrom(h, {
      key: "to",
      label: "To column",
      items: to,
      value: range.to,
      onPick: (picked) => layersChanged(layerRange(view, { ...range, to: picked }, "to")),
    }),
    pickFrom(h, {
      key: "limit",
      label: "Categories shown",
      items: LIMIT_CHOICES,
      value: limitShown(settings.topNcategories),
      onPick: (value) => changed({ topNcategories: Number(value) }),
    }),
    pickFrom(h, {
      key: "sort",
      label: "Category order",
      items: SORTS,
      value: settings.categorySort ?? "per-group",
      onPick: (picked) => changed({ categorySort: picked }),
    }),
    OptionsMenu(h, options, changed),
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
    Changed: ($, { change }) => $.run(exploring(sankeySpec, $.props, change)),
    Measured: ($, { height }) => $.evolve({ height }),
  },
  view: (h) => {
    const { book } = h.reads;
    const { report } = h.queries;
    const exploration = explorationOf(sankeySpec, h.props);
    const { settings } = exploration;
    const { mode: view = "spent" } = settings;
    const range = rangeOf(settings);
    const shown = AsyncResult.getOrElse(report, () => null);
    return ReportShell(h, {
      props: shellProps(h.props, exploration, definitionOf("sankey", exploration)),
      onEmit: { Renamed: changed },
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

export const SankeyPage = reportPage(sankeySpec, SankeyReport);
