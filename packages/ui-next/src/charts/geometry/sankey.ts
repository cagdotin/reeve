import { inside } from "./hit.ts";
import type { Box } from "./bars.ts";
import { sum } from "./number.ts";
import type { Point } from "./path.ts";

export interface FlowLink {
  readonly source: number;
  readonly target: number;
  readonly value: number;
}

export interface SankeyNode extends Box {
  readonly value: number;
}

export interface SankeyBand {
  readonly from: Point;
  readonly to: Point;
  readonly width: number;
}

export interface SankeyLayout {
  readonly nodes: readonly SankeyNode[];
  readonly bands: readonly SankeyBand[];
}

export interface SankeyRoom {
  readonly width: number;
  readonly height: number;
  readonly top: number;
  readonly nodeWidth: number;
  readonly gap: number;
}

interface Placed {
  readonly key: number;
  readonly value: number;
  readonly incoming: readonly number[];
  readonly outgoing: readonly number[];
  depth: number;
  y: number;
  height: number;
}

const ROUNDS = 128;

const COOLING = 0.99;

const middleOf = ({ y, height }: Placed) => y + height / 2;

const valuesAt = (links: readonly FlowLink[], indices: readonly number[]) =>
  sum(indices.map((index) => links[index]?.value ?? 0));

const deepen = (nodes: readonly Placed[], links: readonly FlowLink[], node: Placed) => {
  for (const index of node.outgoing) {
    const target = nodes[links[index]?.target ?? -1];

    if (target !== undefined && target.depth <= node.depth && node.depth < nodes.length) {
      target.depth = node.depth + 1;
      deepen(nodes, links, target);
    }
  }
};

const placedNodes = (count: number, links: readonly FlowLink[]): readonly Placed[] => {
  const indices = links.map((_, index) => index);

  const nodes = Array.from({ length: count }, (_, node): Placed => {
    const incoming = indices.filter((index) => links[index]?.target === node);
    const outgoing = indices.filter((index) => links[index]?.source === node);
    const value = Math.max(valuesAt(links, incoming), valuesAt(links, outgoing));

    return { key: node, value, incoming, outgoing, depth: 0, y: 0, height: 0 };
  });

  for (const node of nodes) {
    if (node.incoming.length === 0) {
      deepen(nodes, links, node);
    }
  }

  const last = Math.max(0, ...nodes.map((node) => node.depth));

  for (const node of nodes) {
    if (node.outgoing.length === 0) {
      node.depth = last;
    }
  }

  return nodes;
};

const spread = (columns: readonly (readonly Placed[])[], height: number, gap: number) => {
  for (const column of columns) {
    let next = 0;

    for (const node of column) {
      node.y = Math.max(node.y, next);
      next = node.y + node.height + gap;
    }

    let limit = height + gap;

    for (const node of column.toReversed()) {
      node.y = Math.min(node.y, limit - node.height - gap);
      limit = node.y;
    }
  }
};

const pull = (
  order: readonly Placed[],
  nodes: readonly Placed[],
  links: readonly FlowLink[],
  strength: number,
  toward: "source" | "target",
) => {
  for (const node of order) {
    const along = toward === "source" ? node.incoming : node.outgoing;
    const total = valuesAt(links, along);

    const weighted = sum(
      along.map((index) => {
        const link = links[index];
        const other = link === undefined ? undefined : nodes[link[toward]];

        return other === undefined || link === undefined ? 0 : middleOf(other) * link.value;
      }),
    );

    if (total !== 0) {
      node.y += (weighted / total - middleOf(node)) * strength;
    }
  }
};

const curveY = (from: number, to: number, progress: number) => {
  const left = 1 - progress;

  return (
    left ** 3 * from +
    3 * left ** 2 * progress * from +
    3 * left * progress ** 2 * to +
    progress ** 3 * to
  );
};

export const bandYAt = ({ from, to }: SankeyBand, x: number): number | null => {
  if (x < from.x || x > to.x) {
    return null;
  }

  const middle = (from.x + to.x) / 2;
  let low = 0;
  let high = 1;

  for (let round = 0; round < 24; round += 1) {
    const progress = (low + high) / 2;
    const left = 1 - progress;

    const reached = left ** 3 * from.x + 3 * left * progress * middle + progress ** 3 * to.x;

    if (reached < x) {
      low = progress;
    } else {
      high = progress;
    }
  }

  return curveY(from.y, to.y, low);
};

const joined = (
  nodes: readonly Placed[],
  links: readonly FlowLink[],
  scale: number,
  { nodeWidth, top }: SankeyRoom,
  step: number,
): readonly SankeyBand[] => {
  const starts: number[] = [];
  const ends: number[] = [];

  for (const node of nodes) {
    const byTarget = node.outgoing.toSorted(
      (a, b) => (nodes[links[a]?.target ?? -1]?.y ?? 0) - (nodes[links[b]?.target ?? -1]?.y ?? 0),
    );

    const bySource = node.incoming.toSorted(
      (a, b) => (nodes[links[a]?.source ?? -1]?.y ?? 0) - (nodes[links[b]?.source ?? -1]?.y ?? 0),
    );

    let start = node.y;
    let end = node.y;

    for (const index of byTarget) {
      const width = (links[index]?.value ?? 0) * scale;
      starts[index] = start + width / 2;
      start += width;
    }

    for (const index of bySource) {
      const width = (links[index]?.value ?? 0) * scale;
      ends[index] = end + width / 2;
      end += width;
    }
  }

  return links.map(({ source, target, value }, index) => ({
    from: { x: (nodes[source]?.depth ?? 0) * step + nodeWidth, y: top + (starts[index] ?? 0) },
    to: { x: (nodes[target]?.depth ?? 0) * step, y: top + (ends[index] ?? 0) },
    width: value * scale,
  }));
};

const stepAside = (
  columns: readonly (readonly Placed[])[],
  links: readonly FlowLink[],
  bands: readonly SankeyBand[],
  height: number,
  gap: number,
) => {
  const nodes = new Map(columns.flat().map((node) => [node.key, node]));

  for (const [depth, column] of columns.entries()) {
    const passing = bands.flatMap((band, index) => {
      const link = links[index];
      const source = nodes.get(link?.source ?? -1)?.depth ?? depth;
      const target = nodes.get(link?.target ?? -1)?.depth ?? depth;

      const middle =
        band.from.x + ((band.to.x - band.from.x) * (depth - source)) / (target - source || 1);

      const y = source < depth && depth < target ? bandYAt(band, middle) : null;

      return y === null ? [] : [{ top: y - band.width / 2, bottom: y + band.width / 2 }];
    });

    const covering = passing
      .filter(({ top, bottom }) =>
        column.some((node) => node.y >= top && node.y + node.height <= bottom),
      )
      .toSorted((a, b) => a.top - b.top);

    if (covering.length === 0) {
      continue;
    }

    let next = 0;

    for (const node of column.toSorted((a, b) => a.y - b.y)) {
      for (const { top, bottom } of covering) {
        if (top <= node.y) {
          next = Math.max(next, bottom + gap);
        }
      }

      node.y = Math.max(node.y, next);
      next = node.y + node.height + gap;
    }

    spread([column], height, gap);
  }
};

export const sankeyLayout = (
  count: number,
  links: readonly FlowLink[],
  room: SankeyRoom,
): SankeyLayout => {
  const { width, height, nodeWidth, top } = room;
  const nodes = placedNodes(count, links);
  const last = Math.max(1, ...nodes.map((node) => node.depth));
  const step = (width - nodeWidth) / last;

  const columns = [...Map.groupBy(nodes, (node) => node.depth)]
    .toSorted(([a], [b]) => a - b)
    .map(([, column]) => column);

  const tallest = Math.max(...columns.map((column) => column.length - 1), 1);
  const gap = Math.min(room.gap, height / 2 / tallest);

  const scales = columns.flatMap((column) => {
    const total = sum(column.map((node) => node.value));

    return total === 0 ? [] : [(height - (column.length - 1) * gap) / total];
  });

  const scale = scales.length === 0 ? 0 : Math.max(0, Math.min(...scales));

  for (const column of columns) {
    for (const [index, node] of column.entries()) {
      node.y = index;
      node.height = node.value * scale;
    }
  }

  const rightward = columns.flat();
  const leftward = columns.toReversed().flat();
  spread(columns, height, gap);

  for (let round = 1, strength = COOLING; round <= ROUNDS; round += 1, strength *= COOLING) {
    pull(leftward, nodes, links, strength, "target");
    spread(columns, height, gap);
    pull(rightward, nodes, links, strength, "source");
    spread(columns, height, gap);
  }

  stepAside(columns, links, joined(nodes, links, scale, { ...room, top: 0 }, step), height, gap);

  return {
    nodes: nodes.map(({ depth, y, height: tall, value }) => ({
      x: depth * step,
      y: top + y,
      width: nodeWidth,
      height: tall,
      value,
    })),
    bands: joined(nodes, links, scale, room, step),
  };
};

export type FlowPart =
  | { readonly part: "node"; readonly index: number }
  | { readonly part: "link"; readonly index: number };

export const flowPartAt = ({ nodes, bands }: SankeyLayout, point: Point): FlowPart | null => {
  const node = nodes.findIndex((each) => each.value > 0 && inside(each, point));

  if (node !== -1) {
    return { part: "node", index: node };
  }

  const link = bands.findLastIndex((band) => {
    const y = bandYAt(band, point.x);

    return y !== null && Math.abs(point.y - y) <= band.width / 2;
  });

  return link === -1 ? null : { part: "link", index: link };
};
