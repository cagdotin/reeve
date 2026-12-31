import { assert, describe, it } from "@effect/vitest";
import { AT_REST, swiped } from "./swipe.ts";
import type { Push } from "./swipe.ts";

const FRAME_MS = 16;

const pushes = (
  xs: readonly number[],
  { from = 0, scrolls = false, y = 0 }: { from?: number; scrolls?: boolean; y?: number } = {},
): readonly Push[] => xs.map((x, index) => ({ at: from + index * FRAME_MS, x, y, scrolls }));

const stepsOf = (...all: readonly (readonly Push[])[]) => {
  let gesture = AT_REST;
  return all.flat().flatMap((push) => {
    const next = swiped(gesture, push);
    ({ gesture } = next);
    return next.step === null ? [] : [next.step];
  });
};

const RIGHT = [-10, -40, -60, -60, -50, -40, -30, -20, -10, -6, -3, -1, -1];

const LEFT = RIGHT.map((x) => -x);

describe("two fingers across the trackpad", () => {
  it("go back once to the right and forward once to the left, momentum included", () => {
    assert.deepStrictEqual(stepsOf(pushes(RIGHT)), ["back"]);
    assert.deepStrictEqual(stepsOf(pushes(LEFT)), ["forward"]);
  });

  it("go back twice for two swipes, with a pause between them or none", () => {
    const next = RIGHT.length * FRAME_MS;
    assert.deepStrictEqual(stepsOf(pushes(RIGHT), pushes(RIGHT, { from: next })), ["back", "back"]);
    assert.deepStrictEqual(stepsOf(pushes(RIGHT), pushes(RIGHT, { from: next + 500 })), [
      "back",
      "back",
    ]);
  });

  it("do nothing for a nudge, or for nudges with a pause between them", () => {
    assert.deepStrictEqual(stepsOf(pushes([-30, -40])), []);
    assert.deepStrictEqual(stepsOf(pushes([-90]), pushes([-90], { from: 400 })), []);
  });

  it("scroll the page when they move down it, however far they stray", () => {
    assert.deepStrictEqual(stepsOf(pushes([-2, -5, -80, -90], { y: 30 })), []);
    assert.deepStrictEqual(stepsOf(pushes([-70, -70], { y: 60 })), []);
  });

  it("scroll a wide table to its edge without leaving the page", () => {
    const reaching = pushes([-40, -60], { scrolls: true });
    const atEdge = pushes([-60, -60, -60, -60], { from: 2 * FRAME_MS });
    assert.deepStrictEqual(stepsOf(reaching, atEdge), []);
    assert.deepStrictEqual(stepsOf(reaching, pushes(RIGHT, { from: 1000 })), ["back"]);
  });
});
