import { assert, describe, it } from "@effect/vitest";
import { Duration } from "effect";
import {
  cameOnline,
  ConnectionStateSchema,
  FIRST_CONNECTION,
  lost,
  opened,
  retried,
  statusOf,
  waitBeforeRetry,
  wentOffline,
} from "./connection.ts";
import type { ConnectionState } from "./connection.ts";

const seconds = (state: ConnectionState) => {
  const wait = waitBeforeRetry(state);

  return wait === null ? null : Duration.toSeconds(wait);
};

const failingFrom = (start: ConnectionState, times: number): readonly ConnectionState[] => {
  if (times === 0) {
    return [];
  }

  const next = lost(retried(start));

  return [next, ...failingFrom(next, times - 1)];
};

describe("the connection to the change feed", () => {
  it("goes live when the feed opens", () => {
    assert.strictEqual(statusOf(FIRST_CONNECTION), "connecting");
    assert.strictEqual(statusOf(opened(FIRST_CONNECTION)), "live");
  });

  it("waits 1, 2, 4, 8, 16 and 30 seconds, then goes offline and waits 30", () => {
    const states = failingFrom(FIRST_CONNECTION, 7);

    assert.deepStrictEqual(states.map(seconds), [1, 2, 4, 8, 16, 30, 30]);
    assert.strictEqual(states.map(statusOf).at(-2), "reconnecting");
    assert.strictEqual(states.map(statusOf).at(-1), "offline");
  });

  it("starts the waits over after it has been live", () => {
    const again = opened(retried(lost(lost(FIRST_CONNECTION))));

    assert.strictEqual(seconds(lost(again)), 1);
  });

  it("opens a new feed for every retry", () => {
    const first = lost(FIRST_CONNECTION);

    assert.deepStrictEqual(
      retried(first),
      ConnectionStateSchema.Connecting({ attempts: 1, run: 1 }),
    );
  });

  it("follows the browser's network, and leaves a live feed alone", () => {
    const live = opened(FIRST_CONNECTION);

    assert.strictEqual(statusOf(wentOffline(live)), "offline");
    assert.strictEqual(statusOf(cameOnline(wentOffline(live))), "connecting");
    assert.strictEqual(cameOnline(live), live);
  });
});
