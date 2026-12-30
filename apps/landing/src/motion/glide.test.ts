import { assert, describe, it } from "@effect/vitest";
import { stepsFrom } from "#motion/glide";

describe("a gliding piece", () => {
  const here = { left: 10, top: 20 };

  it("starts from where it was, fades in when it is new, and rests when it stayed", () => {
    assert.deepStrictEqual(stepsFrom({ left: 10, top: 120 }, here), [
      { translate: "0px 100px" },
      {},
    ]);
    assert.deepStrictEqual(stepsFrom(undefined, here), [{ opacity: 0, translate: "0 6px" }, {}]);
    assert.deepStrictEqual(stepsFrom(here, here), []);
  });
});
