import type { Html } from "effect/ui/html";
import { px } from "./geometry/number.ts";
import { flowPartAt, sankeyLayout } from "./geometry/sankey.ts";
import type { FlowLink, FlowPart, SankeyBand, SankeyLayout } from "./geometry/sankey.ts";
import { TooltipCard } from "./parts.ts";
import type { TooltipRow } from "./parts.ts";
import { ChartFrame, remembered } from "./state.ts";
import type { ChartFrameOptions, ChartView } from "./state.ts";
import { CHROME } from "./theme.ts";

export interface FlowNode {
  readonly name: string;
  readonly color: string;
  readonly hidden?: boolean;
  readonly caption?: string;
}

export interface FlowBand extends FlowLink {
  readonly color: string;
  readonly folded?: readonly TooltipRow[];
}

export interface SankeyOptions extends ChartFrameOptions {
  readonly nodes: readonly FlowNode[];
  readonly links: readonly FlowBand[];
  readonly compact?: boolean;
  readonly format: (value: number) => string;
}

interface Scene extends SankeyOptions {
  readonly layout: SankeyLayout;
  readonly width: number;
}

const roomFor = (compact: boolean, width: number, height: number) => {
  const top = 10;
  const bottom = compact ? 10 : 25;

  return {
    width,
    height: Math.max(0, height - top - bottom),
    top,
    nodeWidth: compact ? 8 : 10,
    gap: compact ? 14 : 23,
  };
};

const bandPath = ({ from, to }: SankeyBand) => {
  const middle = px((from.x + to.x) / 2);

  return `M${px(from.x)},${px(from.y)}C${middle},${px(from.y)} ${middle},${px(to.y)} ${px(to.x)},${px(to.y)}`;
};

const LABEL_GAP = 6;

const Bands = <M>(h: Html.H<M>, { links, layout }: Scene, lit: number | null) =>
  h.g
    .key("bands")
    .attrs({ fill: "none" })
    .children(
      links.map(({ color, value }, index) => {
        const band = layout.bands[index];

        return band === undefined || value <= 0
          ? null
          : h.path.key(String(index)).attrs({
              d: bandPath(band),
              stroke: color,
              "stroke-width": px(band.width),
              "stroke-opacity": lit === index ? "0.85" : "0.45",
            });
      }),
    );

const Nodes = <M>(h: Html.H<M>, { nodes, layout, width, format, compact = false }: Scene) =>
  h.g.key("nodes").children(
    nodes.map(({ name, color, hidden, caption }, index) => {
      const box = layout.nodes[index];

      if (box === undefined || hidden === true || box.value <= 0) {
        return null;
      }

      const before = box.x + box.width + LABEL_GAP > width;
      const middle = box.y + box.height / 2;

      const place = {
        x: px(before ? box.x - LABEL_GAP : box.x + box.width + LABEL_GAP),
        "text-anchor": before ? "end" : "start",
      };

      return h.g.key(String(index)).children(
        h.rect.attrs({
          x: px(box.x),
          y: px(box.y),
          width: px(box.width),
          height: px(box.height),
          rx: "2",
          fill: color,
        }),
        h.svgText
          .attrs({
            ...place,
            y: px(middle),
            "font-size": compact ? "11" : "13",
            fill: CHROME.ink,
          })
          .children(name),
        compact
          ? null
          : h.svgText
              .class("tabular-nums")
              .attrs({ ...place, y: px(middle + 14), "font-size": "11", fill: CHROME.tick })
              .children(caption ?? format(box.value)),
      );
    }),
  );

const described = ({ nodes, links, layout, format }: Scene, { part, index }: FlowPart) => {
  if (part === "node") {
    const box = layout.nodes[index];

    return box === undefined
      ? null
      : {
          at: { x: box.x + box.width / 2, y: box.y + box.height / 2 },
          title: nodes[index]?.name ?? "",
          rows: [{ key: "value", label: "", text: format(box.value) }],
        };
  }

  const link = links[index];
  const band = layout.bands[index];

  return link === undefined || band === undefined
    ? null
    : {
        at: { x: (band.from.x + band.to.x) / 2, y: (band.from.y + band.to.y) / 2 },
        title: `${nodes[link.source]?.name ?? ""} - ${nodes[link.target]?.name ?? ""}`,
        rows: [{ key: "value", label: "", text: format(link.value) }, ...(link.folded ?? [])],
      };
};

const pointedAt = (
  { layout, nodes }: Scene,
  parts: readonly FlowPart[],
  { pointer, index }: ChartView,
): FlowPart | null => {
  if (pointer === null) {
    return index === null ? null : (parts[index] ?? null);
  }

  const found = flowPartAt(layout, pointer);

  return found?.part === "node" && nodes[found.index]?.hidden === true ? null : found;
};

const readable = ({ nodes, links, compact = false }: SankeyOptions): readonly FlowPart[] => {
  if (compact) {
    return [];
  }

  const used = new Set(
    links.flatMap(({ source, target, value }) => (value > 0 ? [source, target] : [])),
  );

  return [
    ...nodes.flatMap(({ hidden }, index): FlowPart[] =>
      hidden !== true && used.has(index) ? [{ part: "node", index }] : [],
    ),
    ...links.flatMap(({ value }, index): FlowPart[] =>
      value > 0 ? [{ part: "link", index }] : [],
    ),
  ];
};

export const SankeyChart = <M>(h: Html.H<M>, options: SankeyOptions) => {
  const { nodes, links, compact = false } = options;
  const parts = readable(options);

  const sceneAt = remembered((width, height): Scene => ({
    ...options,
    width,
    layout: sankeyLayout(nodes.length, links, roomFor(compact, width, height)),
  }));

  return ChartFrame(h, {
    ...options,
    count: parts.length,
    draw: (view) => {
      const scene = sceneAt(view);
      const pointed = pointedAt(scene, parts, view);
      const lit = pointed?.part === "link" ? pointed.index : null;
      const said = compact || pointed === null ? null : described(scene, pointed);

      return {
        drawn: h.g(h.lazy(Bands, scene, lit), h.lazy(Nodes, scene)),
        shown:
          said === null
            ? null
            : {
                at: said.at,
                within: { x: 0, y: 10, width: view.width, height: Math.max(0, view.height - 35) },
                content: TooltipCard(h, said),
              },
      };
    },
  });
};
