import { assert, describe, it } from "@effect/vitest";
import { Schema } from "effect";
import { sum } from "./number.ts";
import { bandYAt, flowPartAt, sankeyLayout } from "./sankey.ts";

const NODES = 9;

const Place = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: NODES - 1 }));

const Links = Schema.Array(
  Schema.Struct({
    a: Place,
    b: Place,
    value: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 90_000 })),
  }),
).check(Schema.isMinLength(1), Schema.isMaxLength(16));

const forward = (links: typeof Links.Type) =>
  links.flatMap(({ a, b, value }) =>
    a === b ? [] : [{ source: Math.min(a, b), target: Math.max(a, b), value }],
  );

const ROOM = { width: 600, height: 400, top: 10, nodeWidth: 10, gap: 23 };

describe("a sankey", () => {
  it.prop(
    "conserves flow: every band is as wide as its value, on both ends",
    [Links],
    ([drawn]) => {
      const links = forward(drawn);
      const { nodes, bands } = sankeyLayout(NODES, links, ROOM);
      const [first] = links;
      const scale = (bands[0]?.width ?? 0) / (first?.value ?? 1);

      for (const [index, node] of nodes.entries()) {
        const widths = (end: "source" | "target") =>
          sum(links.map((link, at) => (link[end] === index ? (bands[at]?.width ?? 0) : 0)));

        assert.closeTo(node.height, Math.max(widths("source"), widths("target")), 1e-6);
      }

      for (const [index, { value }] of links.entries()) {
        assert.closeTo(bands[index]?.width ?? 0, value * scale, 1e-6);
      }
    },
  );

  it.prop("ends every band inside its two nodes", [Links], ([drawn]) => {
    const links = forward(drawn);
    const { nodes, bands } = sankeyLayout(NODES, links, ROOM);

    const ends = bands.flatMap(({ from, to, width }, index) => {
      const link = links[index];

      return [
        { node: nodes[link?.source ?? -1], y: from.y, width },
        { node: nodes[link?.target ?? -1], y: to.y, width },
      ];
    });

    for (const { node = { y: 0, height: 0 }, y, width } of ends) {
      assert.isAtLeast(y - width / 2, node.y - 1e-6);
      assert.isAtMost(y + width / 2, node.y + node.height + 1e-6);
    }
  });

  it.prop("keeps nodes in the room and apart, left to right", [Links], ([drawn]) => {
    const links = forward(drawn);
    const { nodes } = sankeyLayout(NODES, links, ROOM);

    for (const node of nodes) {
      assert.isAtLeast(node.x, 0);
      assert.isAtMost(node.x + node.width, ROOM.width + 1e-6);
      assert.isAtLeast(node.y, ROOM.top - 1e-6);
      assert.isAtMost(node.y + node.height, ROOM.top + ROOM.height + 1e-6);
    }

    for (const column of Map.groupBy(nodes, (node) => node.x).values()) {
      let from = 0;

      for (const { y, height } of column.toSorted((a, b) => a.y - b.y)) {
        assert.isAtLeast(y, from - 1e-6);
        from = y + height;
      }
    }

    for (const { source, target } of links) {
      assert.isBelow(nodes[source]?.x ?? 0, nodes[target]?.x ?? 0);
    }
  });

  it("stacks the bands of a node without gaps", () => {
    const links = [
      { source: 0, target: 1, value: 60 },
      { source: 0, target: 2, value: 40 },
    ];

    const { nodes, bands } = sankeyLayout(3, links, ROOM);
    const [upper, lower] = bands.map(({ from, width }) => [from.y - width / 2, from.y + width / 2]);
    const [node] = nodes;

    assert.closeTo(upper?.[0] ?? 0, node?.y ?? 0, 1e-6);
    assert.closeTo(upper?.[1] ?? 0, lower?.[0] ?? 0, 1e-6);
    assert.closeTo(lower?.[1] ?? 0, (node?.y ?? 0) + (node?.height ?? 0), 1e-6);
  });

  it("moves a small node out from under a wide band that passes it", () => {
    const wide = { source: 0, target: 3, value: 80 };

    const narrow = [
      { source: 0, target: 1, value: 2 },
      { source: 1, target: 2, value: 2 },
      { source: 2, target: 3, value: 2 },
    ];

    const { nodes, bands } = sankeyLayout(4, [wide, ...narrow], ROOM);
    const [passing] = bands;

    for (const node of nodes.slice(1, 3)) {
      const middle = passing === undefined ? null : bandYAt(passing, node.x + node.width / 2);
      const away = Math.abs(node.y + node.height / 2 - (middle ?? 0));

      assert.isAbove(away, (passing?.width ?? 0) / 2);
    }
  });

  it("finds the node or the band under a point, and nothing beside them", () => {
    const layout = sankeyLayout(
      3,
      [
        { source: 0, target: 1, value: 60 },
        { source: 0, target: 2, value: 40 },
      ],
      ROOM,
    );

    const [node] = layout.nodes;
    const [, second] = layout.bands;
    const y = second === undefined ? null : bandYAt(second, 300);

    assert.deepStrictEqual(flowPartAt(layout, { x: 2, y: (node?.y ?? 0) + 5 }), {
      part: "node",
      index: 0,
    });

    assert.deepStrictEqual(flowPartAt(layout, { x: 300, y: y ?? 0 }), { part: "link", index: 1 });
    assert.isNull(flowPartAt(layout, { x: 300, y: 0 }));
  });
});
