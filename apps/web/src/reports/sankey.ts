import type { SankeyLayer, SankeyReport } from "@reeve/contract/catalog";
import { CHROME, MAX_SERIES, seriesColor } from "@reeve/ui/charts/theme";
import { ALL_NODES } from "@reeve/contract/report-inputs";
import type { SankeyMeta } from "./settings.ts";

const NODE_HEIGHT = 35;

export const nodesThatFit = (height: number) => Math.max(2, Math.floor(height / NODE_HEIGHT));

export type Layer = typeof SankeyLayer.Type;

export type SankeyView = NonNullable<SankeyMeta["mode"]>;

export interface LayerRange {
  readonly from: Layer;
  readonly to: Layer;
}

const LAYERS: readonly { readonly layer: Layer; readonly label: string }[] = [
  { layer: "payee", label: "Payee" },
  { layer: "income_category", label: "Income category" },
  { layer: "account", label: "Account" },
  { layer: "budget", label: "Budget" },
  { layer: "category_group", label: "Category group" },
  { layer: "category", label: "Category" },
];

const labelOf = (layer: Layer) => LAYERS.find((each) => each.layer === layer)?.label ?? layer;

const LEFT_OUT: Readonly<Record<SankeyView, Layer>> = { spent: "budget", budgeted: "payee" };

export const layersOf = (view: SankeyView): readonly Layer[] =>
  LAYERS.flatMap(({ layer }) => (layer === LEFT_OUT[view] ? [] : [layer]));

const wholeRange = (view: SankeyView): LayerRange => ({
  from: view === "budgeted" ? "income_category" : "payee",
  to: "category",
});

export const layerRange = (
  view: SankeyView,
  wanted: { readonly from?: Layer | undefined; readonly to?: Layer | undefined },
  changed?: "from" | "to",
): LayerRange => {
  const layers = layersOf(view);
  const whole = wholeRange(view);
  const placeOf = (layer: Layer) => layers.indexOf(layer);
  const kept = (layer: Layer | undefined, fallback: Layer) =>
    layer !== undefined && layers.includes(layer) ? layer : fallback;
  const from = kept(wanted.from, whole.from);
  const to = kept(wanted.to, whole.to);
  if (placeOf(from) < placeOf(to)) {
    return { from, to };
  }
  const at = (place: number, fallback: Layer) => layers[place] ?? fallback;
  const moved = {
    from: { from, to: at(Math.max(placeOf(from) + 1, placeOf(whole.to)), whole.to) },
    to: { from: at(Math.min(placeOf(to) - 1, placeOf(whole.from)), whole.from), to },
    none: whole,
  }[changed ?? "none"];
  return placeOf(moved.from) < placeOf(moved.to) ? moved : whole;
};

export const fromChoices = (view: SankeyView, { to }: LayerRange) => {
  const layers = layersOf(view);
  return layers
    .slice(0, layers.indexOf(to))
    .map((layer) => ({ value: layer, label: `From ${labelOf(layer)}` }));
};

export const toChoices = (view: SankeyView, { from }: LayerRange) => {
  const layers = layersOf(view);
  return layers
    .slice(layers.indexOf(from) + 1)
    .map((layer) => ({ value: layer, label: `To ${labelOf(layer)}` }));
};

const LIMITS = [ALL_NODES, 10, 15, 20, 25, 30];

const DEFAULT_LIMIT = 15;

export const LIMIT_CHOICES = LIMITS.map((limit) => ({
  value: String(limit),
  label: `Show up to ${limit === ALL_NODES ? "all" : limit}`,
}));

export const limitShown = (limit: number | undefined): string =>
  String(limit !== undefined && LIMITS.includes(limit) ? limit : DEFAULT_LIMIT);

type FlowNode = SankeyReport["nodes"][number];

const HEX_DIGITS = 3;

const slotOf = (key: string) => {
  const digits = key.replaceAll(/[^0-9a-f]/giu, "").slice(0, HEX_DIGITS);
  return Number.parseInt(digits === "" ? "0" : digits, 16) % MAX_SERIES;
};

export const flowColor = (node: FlowNode | undefined): string =>
  node === undefined
    ? CHROME.tick
    : {
        positive: seriesColor(2),
        negative: CHROME.out,
        neutral: CHROME.tick,
        primary: seriesColor(0),
        series: seriesColor(slotOf(node.key)),
      }[node.tone];
