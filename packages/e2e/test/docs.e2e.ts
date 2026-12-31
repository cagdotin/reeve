// @effect-diagnostics asyncFunction:off -- Vitest test bodies and fixtures drive Playwright, whose browser API is Promise-only.
import { expectEventually, expectVisible, test } from "../src/fixtures.ts";

test("the footer opens the docs, whose links stay in the app, and leads back", async ({ app }) => {
  const { page } = app;
  await page.goto(`${app.url}/reports`);
  await expectVisible(page.getByRole("heading", { name: "All reports", level: 1 }));

  const rail = page.getByRole("navigation", { name: "Pages" });
  await page.getByRole("contentinfo").getByRole("link", { name: "Docs", exact: true }).click();
  await expectVisible(page.getByRole("heading", { name: "reeve docs", level: 1 }));

  await page.getByRole("main").getByRole("link", { name: "The rules index" }).click();
  await expectVisible(page.getByRole("heading", { name: "Rules", level: 1 }));
  await page.getByRole("main").getByRole("link", { name: "docs/rules/scope.md" }).click();
  await expectVisible(page.getByRole("heading", { name: "Scope", level: 1 }));

  await page
    .getByRole("navigation", { name: "Documents" })
    .getByRole("link", { name: "Architecture" })
    .click();
  await expectVisible(page.getByRole("figure", { name: "Diagram" }).locator("svg"));

  await page.getByRole("button", { name: "Back to app" }).click();
  await page.waitForURL(`${app.url}/reports`);
  await expectVisible(rail.getByRole("link", { name: "Budget", exact: true }));
});

const position = ({ left, top }: { left: number; top: number }) => ({ left, top });

test("Docs has the same pane and title as Settings, and no back button", async ({ app }) => {
  const { page } = app;

  const measure = (name: string, label: string, title: string) =>
    page.evaluate(
      ([paneName, paneLabel, titleText]) => {
        // oxlint-disable-next-line unicorn/consistent-function-scoping -- Playwright serializes this function into the page, so its helpers must live inside it.
        const box = (element: Element | null | undefined) => {
          if (element === null || element === undefined) {
            throw new Error("Expected an element to measure");
          }

          const { left, top, width } = element.getBoundingClientRect();

          return { left, top, width };
        };

        const pane = document.querySelector(`nav[aria-label="${paneName}"]`);

        if (pane === null) {
          throw new Error(`Expected the ${paneName} pane`);
        }

        const heading = [...document.querySelectorAll("main :not(aside, aside *)")].find(
          (element) => element.childElementCount === 0 && element.textContent === titleText,
        );

        return {
          label: [...pane.querySelectorAll("h2")].some(
            (sectionTitle) => sectionTitle.textContent === paneLabel,
          ),
          pane: box(pane.closest("aside")),
          firstLink: box(pane.querySelector("a")),
          title: box(heading),
        };
      },
      [name, label, title] as const,
    );

  await page.goto(`${app.url}/settings/general`);
  await expectVisible(page.getByRole("navigation", { name: "Section" }));
  const settings = await measure("Section", "Settings", "General");

  await page.goto(`${app.url}/docs`);
  await expectVisible(page.getByRole("heading", { name: "reeve docs", level: 1 }));
  await expectEventually(
    async () => {
      const docs = await measure("Documents", "Docs", "reeve docs");

      return { ...docs, title: position(docs.title) };
    },
    { ...settings, title: position(settings.title) },
  );
  await expectEventually(() => page.getByRole("button", { name: "Back", exact: true }).count(), 0);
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

test("on a phone, Docs lists its documents in a sheet", async ({ app }) => {
  const { page } = app;
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${app.url}/budget`);

  await page
    .getByRole("navigation", { name: "Pages" })
    .getByRole("link", { name: "Docs", exact: true })
    .click();
  await expectVisible(page.getByRole("heading", { name: "reeve docs", level: 1 }));

  await page.getByRole("button", { name: "Contents" }).click();
  await page
    .getByRole("dialog", { name: "Documentation" })
    .getByRole("link", { name: "Testing" })
    .click();
  await expectVisible(page.getByRole("heading", { name: "Testing", level: 1 }));
});
