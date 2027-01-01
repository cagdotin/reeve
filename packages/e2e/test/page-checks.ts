// @effect-diagnostics asyncFunction:off -- Playwright's browser API is Promise-only.
import { FEATURES } from "@reeve/contract/features";
import { addDays, today } from "@reeve/contract/rules";
import { expectCount, expectEventually, expectVisible } from "../src/fixtures.ts";
import type { App } from "../src/fixtures.ts";
import type { AppPage } from "../src/pages.ts";
import { inOrder, present } from "../src/steps.ts";
import { expectLooksRight } from "./looks.ts";

const COMPUTER = { width: 1440, height: 900 };

const PHONE = { width: 390, height: 844 };

export const VIEWPORTS = [
  ["a computer", COMPUTER],
  ["a phone", PHONE],
] as const;

export const PAGE_LOOKS =
  "every page has one scroller, the shared content width, controls to scale and words that show and read";

interface FilledPage {
  readonly to: string;
  readonly shows: string;
}

const SHOWN_WITH_DATA = new Map([
  ["/", "Corner Grocer"],
  ["/reports", "Net worth"],
  ["/budget", "Groceries"],
  ["/accounts/all", "Corner Grocer"],
  ["/payees", "Corner Grocer"],
  ["/rules", "food"],
  ["/schedules", "Rent"],
  ["/receipts", "Corner Grocer"],
  ["/products", "Milk"],
  ["/docs", "Every cent has two sides"],
  ["/settings/general", "my-budget.sqlite"],
  ["/settings/books", "My Budget"],
  ["/settings/banks", "Enable Banking"],
  ["/settings/appearance", "Dark"],
  ["/settings/agents", "Point an MCP client"],
  ["/reports/net-worth", "945.00"],
  ["/reports/age-of-money", "0 days"],
  ["/reports/balance-forecast", "1 scheduled transaction"],
  ["/reports/crossover", "945.00"],
  ["/reports/monte-carlo", "Success rate"],
  ["/reports/spending", "Groceries"],
  ["/reports/cash-flow", "945.00"],
  ["/reports/budget-analysis", "45.00"],
  ["/reports/sankey", "Groceries"],
  ["/reports/calendar", "55.00"],
  ["/reports/items", "No item category"],
  ["/reports/custom", "Groceries"],
  ["/reports/summary", "945.00"],
  ["/reports/formula", "Queries"],
  ["/reports/tags", "Tags are #words"],
]);

export const withData = (pages: readonly AppPage[]): readonly FilledPage[] =>
  pages.map(({ to }) => ({
    to,
    shows: present(SHOWN_WITH_DATA.get(to), `what ${to} shows once the book is seeded`),
  }));

export const seedAccount = (run: App["run"]) =>
  run("create_account", { name: "Checking", balance: 100_000 });

export const seedBook = async (run: App["run"]) => {
  const account = await seedAccount(run);
  const { id: groupId } = await run("create_category_group", { name: "Usual" });
  const groceries = await run("create_category", { name: "Groceries", groupId });
  await run("create_transaction", {
    account: account.id,
    date: today(),
    amount: -4500,
    payee: "Corner Grocer",
    category: groceries.id,
  });
  await run("create_transaction", {
    account: account.id,
    date: today(),
    amount: -1000,
    payee: "Kiosk",
  });
  await run("create_schedule", {
    name: "Rent",
    account: account.id,
    amount: -50_000,
    amountOp: "is",
    date: addDays(today(), 5),
    dateOp: "is",
    payee: "Landlord",
  });
  await run("create_rule", {
    conditions: [{ field: "payee", op: "contains", value: "Grocer" }],
    actions: [{ op: "set", field: "notes", value: "food" }],
    recategorize: false,
  });
  return account;
};

export const seedPurchases = async (run: App["run"]): Promise<readonly FilledPage[]> => {
  if (!FEATURES.purchases) {
    return [];
  }
  const product = await run("create_product", { name: "Milk" });
  const { receipt } = await run("create_receipt", {
    date: today(),
    payee: "Corner Grocer",
    total: 1000,
    lines: [
      { text: "Bread", lineTotal: 600 },
      { text: "Milk 1L", lineTotal: 400, productId: product.id },
    ],
  });
  return [
    { to: `/products/${product.id}`, shows: "Corner Grocer" },
    { to: `/receipts/${receipt.id}`, shows: "Bread" },
  ];
};

const nestedScrollers = () => {
  const frame = document
    .querySelector('[data-slot="page"]')
    ?.closest('[data-slot="scroll-area-viewport"]');
  const sidebar = document.querySelector('aside[aria-label="Sidebar"]');
  return [...document.querySelectorAll<HTMLElement>("body *")].filter((element) => {
    const scrolls = ["auto", "scroll"].includes(getComputedStyle(element).overflowY);
    return (
      element !== frame &&
      sidebar?.contains(element) !== true &&
      scrolls &&
      element.scrollHeight > element.clientHeight + 1
    );
  }).length;
};

const offEdges = () => {
  const main = document.querySelector("main");
  if (main === null) {
    throw new Error("Expected the page to have a main element");
  }
  const style = getComputedStyle(main);
  const frame = main.getBoundingClientRect();
  const boxes = [...main.children].flatMap((child) => {
    const box = child.getBoundingClientRect();
    return box.width > 1 ? [box] : [];
  });
  const left = Math.min(...boxes.map((box) => box.left)) - frame.left;
  const right = frame.right - Math.max(...boxes.map((box) => box.right));
  const top = Math.min(...boxes.map((box) => box.top)) - frame.top;
  return [
    left - Number(style.paddingLeft.replace(/px$/u, "")),
    right - Number(style.paddingRight.replace(/px$/u, "")),
    top - Number(style.paddingTop.replace(/px$/u, "")),
  ]
    .map(Math.round)
    .join(" ");
};

const offScale = () =>
  [
    ...document.querySelectorAll<HTMLElement>(
      '[data-slot="button"], [data-slot="input-control"], [data-slot="select-trigger"], [data-slot="toggle-group"]',
    ),
  ]
    .flatMap((control) => {
      const { height } = control.getBoundingClientRect();
      return height > 0 && ![32, 24].includes(height)
        ? [`${height} ${control.getAttribute("data-slot")} ${control.textContent?.slice(0, 24)}`]
        : [];
    })
    .join(", ");

export const expectPagesLookRight = async (
  { page, url }: App,
  viewport: typeof COMPUTER,
  pages: readonly FilledPage[],
) => {
  await page.setViewportSize(viewport);
  await inOrder(pages, async ({ shows, to }, index) => {
    await page.goto(`${url}${to}`);
    const main = page.getByRole("main");
    await expectVisible(page.getByRole("heading", { level: 1 }));
    await expectCount(main, 1);
    await expectEventually(async () => {
      const found = await main.getByText(shows).filter({ visible: true }).count();
      return `${to} ${found > 0 ? "shows" : "lacks"} ${shows}`;
    }, `${to} shows ${shows}`);
    await expectCount(main.getByLabel("Loading"), 0);
    await expectEventually(async () => `${to} ${await page.evaluate(nestedScrollers)}`, `${to} 0`);
    await expectCount(page.locator('[data-slot="scroll-area-scrollbar"]'), 0);
    if (to !== "/budget") {
      await expectEventually(async () => `${to} ${await page.evaluate(offEdges)}`, `${to} 0 0 0`);
    }
    if (viewport !== PHONE && !to.startsWith("/receipts/")) {
      await expectEventually(async () => `${to}: ${await page.evaluate(offScale)}`, `${to}: `);
    }
    const themes = index % 2 === 0 ? (["light", "dark"] as const) : (["dark", "light"] as const);
    await inOrder(viewport === PHONE ? ["dark" as const] : themes, (theme) =>
      expectLooksRight(page, theme),
    );
  });
};
