// @effect-diagnostics asyncFunction:off -- Vitest test bodies and fixtures drive Playwright, whose browser API is Promise-only.
import { expectEventually, test } from "../src/fixtures.ts";

test("a link to a heading scrolls there, within a document and on arrival", async ({ app }) => {
  const { page } = app;
  await page.goto(`${app.url}/docs/technical/testing`);
  const bugs = page.getByRole("heading", { name: "Known bugs caught" });

  const isNearTop = async () => {
    const box = await bugs.boundingBox();

    return box !== null && box.y > 0 && box.y < 300;
  };
  await expectEventually(isNearTop, false);
  await page.getByRole("link", { name: "the known-bug table" }).click();
  await expectEventually(isNearTop, true);
  await page.goto("about:blank");
  await page.goto(`${app.url}/docs/technical/testing#known-bugs-caught`);
  await expectEventually(isNearTop, true);
});
