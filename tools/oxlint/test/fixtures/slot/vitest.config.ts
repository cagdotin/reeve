import { defineConfig } from "vitest/config";

import { oneTestRunAtATime } from "../../../../../scripts/slot.ts";

export default defineConfig({
  plugins: [oneTestRunAtATime()],
  test: { include: ["nested.fixture.ts"], root: import.meta.dirname },
});
