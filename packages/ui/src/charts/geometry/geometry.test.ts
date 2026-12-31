import { assert, describe, it } from "@effect/vitest";
import { Schema } from "effect";
import { foldSeries } from "../fold.ts";
import { barSlots, boxPath } from "./bars.ts";
import { nearest } from "./hit.ts";
import { sum } from "./number.ts";
import { areaPath, linePath } from "./path.ts";
import { ringSlices, sliceAt, sliceMiddle, slicePath } from "./ring.ts";
import { niceTicks } from "./scale.ts";
import { sparkPoints, trendHeights } from "./spark.ts";
import { stackedBySign, stackedInOrder } from "./stack.ts";
import { shorten, textWidth, wrapped } from "./text.ts";

const Amount = Schema.Int.check(Schema.isBetween({ minimum: -9_000_000, maximum: 9_000_000 }));

const Amounts = Schema.Array(Amount).check(Schema.isMinLength(1), Schema.isMaxLength(12));

const Table = Schema.Array(Schema.Tuple([Amount, Amount, Amount])).check(
  Schema.isMinLength(1),
  Schema.isMaxLength(6),
);

describe("ticks", () => {
  it.prop("cover the values in five even steps", [Amount, Amount], ([a, b]) => {
    const [low, high] = [Math.min(a, b), Math.max(a, b)];
    const ticks = niceTicks(low, high);
    const [first = 0, second = 0] = ticks;

    assert.lengthOf(ticks, 5);
    assert.isAtMost(first, low);
    assert.isAtLeast(ticks.at(-1) ?? 0, high);

    for (const [index, tick] of ticks.entries()) {
      assert.closeTo(tick, first + index * (second - first), 1e-3);
    }

    if (low < 0 && high > 0) {
      assert.include(ticks, 0);
    }
  });

  it.prop(
    "are whole numbers when asked",
    [Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 40 }))],
    ([high]) => {
      assert.isTrue(niceTicks(0, high, true).every((tick) => Number.isInteger(tick)));
    },
  );

  it("steps in round numbers", () => {
    assert.deepStrictEqual(
      niceTicks(0, 8_660_592),
      [0, 2_500_000, 5_000_000, 7_500_000, 10_000_000],
    );

    assert.deepStrictEqual(
      niceTicks(-557_000, 973_000),
      [-1_000_000, -500_000, 0, 500_000, 1_000_000],
    );

    assert.deepStrictEqual(niceTicks(181, 246), [180, 200, 220, 240, 260]);
    assert.deepStrictEqual(niceTicks(0, 0), [0, 1, 2, 3, 4]);
  });
});

describe("stacks", () => {
  it.prop("sum to their parts", [Table], ([rows]) => {
    for (const stacked of [stackedBySign, stackedInOrder]) {
      const spans = stacked(rows);

      for (const [row, values] of rows.entries()) {
        for (const [index, value] of values.entries()) {
          const [from, to] = spans[row]?.[index] ?? [0, 0];

          assert.strictEqual(to - from, value);
        }
      }
    }
  });

  it.prop("end at the total: signs apart, or all in order", [Table], ([rows]) => {
    for (const index of [0, 1, 2]) {
      const column = rows.map((row) => row[index] ?? 0);
      const signed = stackedBySign(rows).map((row) => row[index]?.[1] ?? 0);

      assert.strictEqual(Math.max(0, ...signed), sum(column.filter((value) => value > 0)));
      assert.closeTo(Math.min(0, ...signed), sum(column.filter((value) => value < 0)), 0);
      assert.strictEqual(stackedInOrder(rows).at(-1)?.[index]?.[1], sum(column));
    }
  });

  it("count a missing value as nothing", () => {
    assert.deepStrictEqual(stackedInOrder([[5], [null], [2]]), [[[0, 5]], [[5, 5]], [[5, 7]]]);
  });
});

describe("bars", () => {
  const Count = Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 6 }));
  const Band = Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 300 }));
  const Size = Schema.optionalKey(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 60 })));

  it.prop(
    "sit side by side in the middle of their band",
    [Count, Band, Schema.Struct({ size: Size, most: Size })],
    ([count, band, sizes]) => {
      const slots = barSlots(count, band, sizes);
      let from = 0;

      for (const { offset, width } of slots) {
        assert.isAtLeast(offset, from - 1e-9);
        from = offset + width;
      }

      assert.closeTo(slots[0]?.offset ?? 0, band - from, 1e-6);
    },
  );

  it("leave a tenth of the band free on each side, up to their widest", () => {
    assert.deepStrictEqual(barSlots(1, 50, {}), [{ offset: 5, width: 40 }]);
    assert.deepStrictEqual(barSlots(1, 50, { most: 24 }), [{ offset: 13, width: 24 }]);

    assert.deepStrictEqual(barSlots(2, 60, { size: 20 }), [
      { offset: 8, width: 20 },
      { offset: 32, width: 20 },
    ]);
  });

  it("round only the corners asked for", () => {
    const box = { x: 0, y: 0, width: 20, height: 40 };

    assert.strictEqual(boxPath(box, [0, 0, 0, 0]), "M0,0H20V40H0V0Z");
    assert.strictEqual(boxPath(box, [4, 4, 0, 0]), "M4,0H16A4,4 0 0 1 20,4V40H0V4A4,4 0 0 1 4,0Z");
    assert.include(boxPath({ ...box, height: 2 }, [4, 4, 0, 0]), "A1,1");
  });
});

describe("paths", () => {
  const points = [{ x: 0, y: 0 }, { x: 10, y: 10 }, null, { x: 30, y: 5 }, { x: 40, y: 5 }];

  it("break at a gap", () => {
    assert.strictEqual(linePath(points, "linear"), "M0,0L10,10M30,5L40,5");
  });

  it("close an area back along its lower edge", () => {
    const edges = [
      { x: 0, top: 1, bottom: 9 },
      { x: 10, top: 2, bottom: 8 },
    ];

    assert.strictEqual(areaPath(edges, "linear"), "M0,1L10,2L10,8L0,9Z");
  });
});

describe("the nearest slot", () => {
  it.prop("is the one a search of all of them finds", [Amounts, Amount], ([amounts, at]) => {
    const centers = [...new Set(amounts)].toSorted((a, b) => a - b);
    const found = nearest(centers, at);
    const least = Math.min(...centers.map((center) => Math.abs(center - at)));

    assert.strictEqual(Math.abs((centers[found ?? -1] ?? Number.NaN) - at), least);
  });

  it("is nothing without slots", () => {
    assert.isNull(nearest([], 4));
  });
});

describe("a ring", () => {
  const Parts = Schema.Array(
    Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 9000 })),
  ).check(Schema.isMinLength(1), Schema.isMaxLength(8));

  it.prop("goes once around, in proportion, and finds each part", [Parts], ([values]) => {
    const ring = ringSlices(values, 300, 200);
    const total = sum(values);

    assert.closeTo(ring.slices.at(-1)?.to ?? 0, 2 * Math.PI, 1e-9);

    for (const [index, slice] of ring.slices.entries()) {
      const share = (slice.to - slice.from) / (2 * Math.PI);

      assert.closeTo(share, (values[index] ?? 0) / total, 1e-9);
      assert.strictEqual(sliceAt(ring, sliceMiddle(ring, slice)), index);
    }
  });

  it("draws a lone part as a whole ring, and nothing for nothing", () => {
    const whole = ringSlices([5], 100, 100);
    const [slice = { from: 0, to: 0 }] = whole.slices;

    assert.include(slicePath(whole, slice), "ZM");
    assert.isNull(sliceAt(whole, whole.center));
    assert.strictEqual(slicePath(whole, { from: 0, to: 0 }), "");
  });
});

describe("text", () => {
  it.prop(
    "fits the room it is shortened to",
    [Schema.String.check(Schema.isMinLength(3))],
    ([text]) => {
      assert.isAtMost(textWidth(shorten(text, 60)), 60);
    },
  );

  it("wraps by word and shortens the last line", () => {
    const name = "Sourdough bread from the bakery round the corner";

    assert.deepStrictEqual(wrapped(name, 132, 3), [
      "Sourdough bread from",
      "the bakery round the",
      "corner",
    ]);

    assert.deepStrictEqual(wrapped(name, 132, 2), [
      "Sourdough bread from",
      "the bakery round the cor…",
    ]);
  });
});

describe("small lines", () => {
  it.prop("stay in their box", [Amounts], ([values]) => {
    for (const { x, y } of sparkPoints(values, 56, 18)) {
      assert.isTrue(x >= 0 && x <= 56 && y >= 0 && y <= 18);
    }

    for (const y of trendHeights(values.map(Math.abs), 1200).heights) {
      assert.isTrue(y >= 10 - 1e-9 && y <= 90 + 1e-9);
    }
  });
});

describe("folding series", () => {
  it.prop("keeps every member once, the largest by name", [Amounts], ([sizes]) => {
    const items = sizes.map((size, index) => ({ id: `s${index}`, name: `S${index}`, size }));
    const folded = foldSeries(items, 4);
    const members = folded.flatMap((each) => each.members);

    assert.isAtMost(folded.length, 4);
    assert.sameMembers(
      members,
      items.map((item) => item.id),
    );

    const other = folded.find((each) => each.members.length > 1);
    const named = items.filter((item) => folded.some((each) => each.id === item.id));
    const hidden = items.filter((item) => other?.members.includes(item.id) === true);

    assert.isAtMost(
      Math.max(...hidden.map((item) => item.size)),
      Math.min(...named.map((item) => item.size)),
    );
  });
});
