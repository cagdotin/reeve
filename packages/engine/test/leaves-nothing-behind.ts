import { FEATURES } from "@reeve/contract/features";
import { afterAll, expect, vi } from "vitest";
import { setPurchases } from "./purchases.ts";

export const leavesNothingBehind = (purchases: boolean) => {
  setPurchases(purchases);

  afterAll(() => {
    expect(
      { fakeTimers: vi.isFakeTimers(), purchases: FEATURES.purchases },
      "This file shares its process with other engine tests and left a change behind. The next file would run with it. Fix: restore it in `afterEach`.",
    ).toEqual({ fakeTimers: false, purchases });
  });
};
