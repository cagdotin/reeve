import { TimeFrameMode } from "@reeve/contract/catalog";
import { addMonths, currentMonth } from "@reeve/contract/rules";
import { assert, describe, it } from "@effect/vitest";
import { Schema } from "effect";
import { frameOf, liveFrame } from "@reeve/contract/report-inputs";
import { FRAME_PRESETS, heldOrLive, monthChoices, spanOf, withEnd, withStart } from "./frames.ts";

const Back = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 60 }));

const now = currentMonth();

describe("a report's range", () => {
  it.prop(
    "never ends before it starts, whatever its mode",
    [TimeFrameMode, Back, Back],
    ([mode, start, length]) => {
      const first = addMonths(now, -start);
      const span = spanOf({ start: first, end: addMonths(first, length), mode });
      assert.isTrue(mode === "full" || span.start <= span.end, `${span.start} to ${span.end}`);
    },
  );

  it.prop("keeps its length as a live range moves", [Back, Back], ([start, length]) => {
    const first = addMonths(now, -start);
    const live = spanOf({ start: first, end: addMonths(first, length), mode: "sliding-window" });
    assert.deepStrictEqual(live, { start: addMonths(now, -length), end: now });
  });

  it.prop("moves its other end along when one passes it", [Back, Back], ([from, to]) => {
    const span = { start: addMonths(now, -from), end: now };
    const month = addMonths(now, -to);
    for (const frame of [withStart(span, month), withEnd(span, month)]) {
      assert.isTrue(frame.start <= frame.end);
      assert.strictEqual(frame.mode, "static");
    }
  });

  it("freezes to the months shown, and goes live again", () => {
    const frozen = heldOrLive(liveFrame(3));
    assert.deepStrictEqual(frozen, { start: addMonths(now, -2), end: now, mode: "static" });
    assert.strictEqual(heldOrLive(frozen).mode, "sliding-window");
  });

  it("fills what a saved range leaves out", () => {
    assert.deepStrictEqual(frameOf({ mode: "lastYear" }, liveFrame()), {
      ...liveFrame(),
      mode: "lastYear",
    });
  });

  it("offers quarters of three months, and all time from the first transaction", () => {
    const spans = new Map(
      FRAME_PRESETS.map(({ frame, label }) => [label, spanOf(frame("2020-03"))]),
    );
    const quarter = spans.get("Current quarter");
    assert.strictEqual(spans.get("All time")?.start, "2020-03");
    assert.strictEqual(quarter?.end, addMonths(quarter?.start ?? "", 2));
    assert.strictEqual(spans.get("Previous quarter")?.end, addMonths(quarter?.start ?? "", -1));
    assert.include(["01", "04", "07", "10"], quarter?.start.slice(5));
  });

  it("lists months newest first", () => {
    assert.deepStrictEqual(
      monthChoices("2026-01", "2026-03").map(({ label }) => label),
      ["Mar 2026", "Feb 2026", "Jan 2026"],
    );
  });
});
