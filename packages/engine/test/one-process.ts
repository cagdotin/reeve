import { afterAll, expect, vi } from "vitest";

afterAll(() => {
  expect(
    vi.isFakeTimers(),
    "This file shares its process with other engine tests and left fake timers on. The next file would run with them. Fix: restore them in `afterEach`.",
  ).toBe(false);
});
