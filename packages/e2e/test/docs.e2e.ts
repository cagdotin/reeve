// @effect-diagnostics asyncFunction:off -- Vitest test bodies and fixtures drive Playwright, whose browser API is Promise-only.
import { expectCount, expectEventually, expectVisible, test } from "../src/fixtures.ts";

test("the footer opens the docs, whose links stay in the app, and leads back", async ({ app }) => {
  const { page } = app;
  await page.goto(`${app.url}/reports`);
  await expectVisible(page.getByRole("heading", { name: "All reports", level: 1 }));
  const rail = page.getByRole("navigation", { name: "Pages" });
  await page.getByRole("contentinfo").getByRole("link", { name: "Docs", exact: true }).click();
  await expectVisible(page.getByRole("heading", { name: "reeve docs", level: 1 }));
  await page.getByRole("main").getByRole("link", { name: "Change reeve" }).click();
  await expectVisible(page.getByRole("heading", { name: "Change reeve", level: 1 }));
  const list = page.getByRole("navigation", { name: "Documents" });
  await list.getByRole("button", { name: "How it works" }).click();
  await list.getByRole("link", { name: "How reeve works" }).click();
  await expectVisible(page.getByRole("figure", { name: "Diagram" }).locator("svg").first());
  await page.getByRole("button", { name: "Back to app" }).click();
  await page.waitForURL(`${app.url}/reports`);
  await expectVisible(rail.getByRole("link", { name: "Budget", exact: true }));
});

test("the front page has no list of its own, and a path brings one", async ({ app }) => {
  const { page } = app;
  const list = page.getByRole("navigation", { name: "Documents" });
  const paths = page.getByRole("navigation", { name: "Section" });
  await page.goto(`${app.url}/docs`);
  await expectVisible(page.getByRole("heading", { name: "reeve docs", level: 1 }));
  await expectCount(page.getByRole("complementary", { name: "Sidebar" }), 0);
  await expectCount(paths, 0);
  const card = page.getByRole("main").getByRole("link", { name: "Guides", exact: true });
  const title = await card.boundingBox();
  await page.mouse.click(title?.x ?? 0, (title?.y ?? 0) - 80);
  await expectVisible(list.getByRole("link", { name: "Set up reeve" }));
  await expectVisible(paths.getByRole("link", { name: "Guides", exact: true }));
  await page.getByRole("link", { name: "Docs home" }).click();
  await expectVisible(page.getByRole("heading", { name: "reeve docs", level: 1 }));
  await page.getByRole("button", { name: "Back to app" }).click();
  await page.waitForURL(`${app.url}/`);
});

test("the list is a tree with the open document's branch open, and its filter reaches both paths", async ({
  app,
}) => {
  const { page } = app;
  const list = page.getByRole("navigation", { name: "Documents" });
  const branch = (name: string) => list.getByRole("button", { name, exact: true });
  await page.goto(`${app.url}/docs/guides`);
  await expectVisible(list.getByRole("link", { name: "Set up reeve" }));
  await expectCount(list.getByRole("link", { name: "Connect a bank" }), 0);
  await branch("Bring your money in").click();
  await expectVisible(list.getByRole("link", { name: "Connect a bank" }));
  await branch("Start here").click();
  await expectCount(list.getByRole("link", { name: "Set up reeve" }), 0);
  await page
    .getByRole("navigation", { name: "Section" })
    .getByRole("link", { name: "Technical", exact: true })
    .click();
  await expectVisible(page.getByRole("heading", { name: "How reeve works", level: 1 }));
  await expectCount(branch("Start here"), 0);
  await branch("Rules for changes").click();
  await expectCount(list.getByRole("link", { name: "Ledger" }), 0);
  await branch("The money").click();
  await list.getByRole("link", { name: "Ledger" }).click();
  await expectVisible(page.getByRole("heading", { name: "Ledger", level: 1 }));
  await page.getByRole("searchbox", { name: "Filter Docs" }).fill("connect");
  await expectVisible(list.getByRole("heading", { name: "Guides: Bring your money in" }));
  await list.getByRole("link", { name: "Connect a bank" }).click();
  await expectVisible(page.getByRole("heading", { name: "Connect a bank", level: 1 }));
});

test("the top bar is the app's: a toggle that folds the list, search, and back and forward", async ({
  app,
}) => {
  const { page } = app;
  const bar = page.getByRole("banner");
  const sidebar = page.getByRole("complementary", { name: "Sidebar" });
  const filter = page.getByRole("searchbox", { name: "Filter Docs" });
  const widthOf = async () => {
    const box = await sidebar.boundingBox();
    return box?.width;
  };
  const leftOf = async (name: string) => {
    const box = await bar.getByRole("button", { name }).boundingBox();
    return box?.x;
  };
  await page.goto(`${app.url}/reports`);
  await expectVisible(bar.getByRole("button", { name: "Collapse sidebar" }));
  const names = ["Collapse sidebar", "Search and commands", "Go back", "Go forward"];
  const inApp = await Promise.all(names.map(leftOf));
  await page.goto(`${app.url}/docs/guides`);
  await expectVisible(filter);
  await expectEventually(() => Promise.all(names.map(leftOf)), inApp);

  await bar.getByRole("button", { name: "Collapse sidebar" }).click();
  await expectEventually(widthOf, 8);
  await expectCount(filter, 0);
  await expectVisible(bar.getByRole("button", { name: "Back to app" }));
  await page.keyboard.press("ControlOrMeta+b");
  await expectVisible(filter);
  await expectEventually(widthOf, 256);

  await page.getByRole("main").getByRole("link", { name: "Set up reeve" }).first().click();
  await expectVisible(page.getByRole("heading", { name: "Set up reeve", level: 1 }));
  await bar.getByRole("button", { name: "Go back" }).click();
  await expectVisible(page.getByRole("heading", { name: "How to use reeve", level: 1 }));

  await page.keyboard.press("ControlOrMeta+b");
  await expectEventually(widthOf, 8);
  await bar.getByRole("button", { name: "Back to app" }).click();
  await page.waitForURL(`${app.url}/`);
  await expectVisible(bar.getByRole("button", { name: "Collapse sidebar" }));
});

test("the list opens where the document is", async ({ app }) => {
  const { page } = app;
  await page.goto(`${app.url}/docs/rules/fence`);
  const here = page
    .getByRole("navigation", { name: "Documents" })
    .getByRole("link", { name: "Fence" });
  await expectEventually(async () => {
    const box = await here.boundingBox();
    const height = page.viewportSize()?.height ?? 0;
    return box !== null && box.y > 0 && box.y + box.height < height;
  }, true);
  await expectEventually(() => here.getAttribute("aria-current"), "page");
  await page.goto(`${app.url}/docs/rules/ledger`);
  await expectVisible(page.getByRole("heading", { name: "Ledger", level: 1 }));
  const rightOf = async (place: typeof here) => {
    const box = await place.boundingBox();
    return box === null ? 0 : box.x + box.width;
  };
  const open = page
    .getByRole("navigation", { name: "Documents" })
    .getByRole("link", { name: "Ledger", exact: true });
  const edge = await rightOf(page.getByRole("complementary", { name: "Sidebar" }));
  await expectEventually(() => rightOf(open), edge - 8);
});

test("setting up on the page changes the open book", async ({ app }) => {
  const { page } = app;
  await page.goto(`${app.url}/docs/guides/set-up`);
  const named = page.getByRole("region", { name: "Your book" });
  await named.getByLabel("Name").fill("Home");
  await named.getByLabel("Currency").fill("eur");
  await named.getByRole("button", { name: "Save" }).click();
  await expectEventually(async () => {
    const { settings } = await app.run("get_book", {});
    return [settings.name, settings.currency];
  }, ["Home", "EUR"]);

  const accounts = page.getByRole("region", { name: "Your accounts" });
  await accounts.getByLabel("Name").fill("Checking");
  await accounts.getByLabel("Balance today").fill("1200");
  await accounts.getByRole("button", { name: "Add account" }).click();
  await expectVisible(accounts.getByRole("link", { name: "Checking" }));

  const common = page.getByRole("region", { name: "Common categories" });
  await common.getByLabel("Travel").click();
  await common.getByLabel("Insurance").click();
  await common.getByRole("button", { name: "Add 2 to your book" }).click();
  await expectCount(common.getByLabel("Travel"), 0);

  const progress = page.getByRole("region", { name: "How far you are" });
  await expectVisible(progress.getByText("1 account", { exact: true }));
  await page.getByRole("main").getByRole("link", { name: "Budget", exact: true }).click();
  await page.waitForURL(`${app.url}/budget`);
  await expectVisible(page.getByText("Travel", { exact: true }).first());
});

test("Docs has the same pane as Settings", async ({ app }) => {
  const { page } = app;
  const paneOf = (name: string) =>
    page.evaluate((paneName) => {
      const pane = document.querySelector(`nav[aria-label="${paneName}"]`)?.closest("aside");
      if (pane === null || pane === undefined) {
        throw new Error(`Expected the ${paneName} pane`);
      }
      const { left, top, width } = pane.getBoundingClientRect();
      return { left, top, width };
    }, name);
  await page.goto(`${app.url}/settings/general`);
  await expectVisible(page.getByRole("navigation", { name: "Section" }));
  const settings = await paneOf("Section");
  await page.goto(`${app.url}/docs/guides`);
  await expectVisible(page.getByRole("navigation", { name: "Documents" }));
  await expectEventually(() => paneOf("Documents"), settings);
  await expectEventually(
    () =>
      page.evaluate(() => {
        const pane = document.querySelector("aside")?.getBoundingClientRect().right ?? 0;
        return [...document.querySelectorAll('nav[aria-label="Documents"] a')].filter(
          (link) => link.getBoundingClientRect().right > pane,
        ).length;
      }),
    0,
  );
});

test("on a phone, tabs switch the path and a sheet lists it", async ({ app }) => {
  const { page } = app;
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${app.url}/budget`);
  await page
    .getByRole("navigation", { name: "Pages" })
    .getByRole("link", { name: "Docs", exact: true })
    .click();
  await expectVisible(page.getByRole("heading", { name: "reeve docs", level: 1 }));
  const contents = page.getByRole("button", { name: "Contents" });
  await expectCount(contents, 0);
  await page.getByRole("main").getByRole("link", { name: "Guides", exact: true }).click();
  await page
    .getByRole("navigation", { name: "Section" })
    .getByRole("link", { name: "Technical", exact: true })
    .click();
  await expectVisible(page.getByRole("heading", { name: "How reeve works", level: 1 }));
  await contents.click();
  const sheet = page.getByRole("dialog", { name: "Technical" });
  await expectVisible(sheet.getByRole("link", { name: "How reeve works" }));
  await expectCount(sheet.getByRole("link", { name: "Set up reeve" }), 0);
  await sheet.getByRole("button", { name: "Work on reeve" }).click();
  await sheet.getByRole("link", { name: "Testing" }).click();
  await expectVisible(page.getByRole("heading", { name: "Testing", level: 1 }));
});
