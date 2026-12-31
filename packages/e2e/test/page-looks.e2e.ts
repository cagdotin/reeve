// @effect-diagnostics asyncFunction:off -- Vitest test bodies and fixtures drive Playwright, whose browser API is Promise-only.
import { test } from "../src/fixtures.ts";
import { DESTINATIONS, pagesOf } from "../src/pages.ts";
import {
  expectPagesLookRight,
  PAGE_LOOKS,
  seedBook,
  seedPurchases,
  VIEWPORTS,
  withData,
} from "./page-checks.ts";

for (const [name, viewport] of VIEWPORTS) {
  test(`on ${name}, ${PAGE_LOOKS}`, async ({ app }) => {
    const account = await seedBook(app.run);
    const purchases = await seedPurchases(app.run);
    await expectPagesLookRight(app, viewport, [
      ...withData(DESTINATIONS.flatMap(pagesOf)),
      { to: `/accounts/${account.id}`, shows: "Corner Grocer" },
      ...purchases,
    ]);
  });
}
