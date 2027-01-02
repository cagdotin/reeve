import { defineConfig } from "vitest/config";

import { oneTestRunAtATime } from "../../scripts/slot.ts";

const workersBeforeChromiumAndServersOverloadTheMachine = 4;

export default defineConfig({
  plugins: [oneTestRunAtATime()],
  test: {
    root: import.meta.dirname,
    include: ["test/**/*.e2e.ts", "../../apps/{landing,pi}/test/**/*.e2e.ts"],
    globalSetup: ["src/global-setup.ts"],
    // oxlint-disable-next-line landmines/no-flake-masking-timeout -- Every test starts its own reeve server and Chromium context, which outlasts the 5 s default on a cold machine.
    testTimeout: 60_000,
    // oxlint-disable-next-line landmines/no-flake-masking-timeout -- The file-scoped fixture launches Chromium, which outlasts the 5 s default on a cold machine.
    hookTimeout: 60_000,
    maxWorkers: workersBeforeChromiumAndServersOverloadTheMachine,
  },
});
