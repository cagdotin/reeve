// @effect-diagnostics asyncFunction:off -- Vitest test bodies and fixtures drive Playwright, whose browser API is Promise-only.
import { expect } from "vitest";
import {
  expectCount,
  expectEventually,
  expectHidden,
  expectValues,
  expectVisible,
} from "../src/fixtures.ts";
import { test } from "../src/pi.ts";
import type { Pi } from "../src/pi.ts";
import { inOrder } from "../src/steps.ts";

const PAYEES = ["Billa", "Spar", "Netflix"];

const seeded = async ({ run }: Pi) => {
  const giro = await run("create_account", { name: "Giro", balance: 250_000 });
  await run("create_account", { name: "Cash", balance: 12_000 });
  await inOrder(
    Array.from({ length: 36 }, (_, index) => index),
    async (index) => {
      await run("create_transaction", {
        account: giro.id,
        date: `2026-12-${String((index % 28) + 1).padStart(2, "0")}`,
        amount: -(500 + index * 137),
        payee: PAYEES[index % PAYEES.length] ?? "Billa",
      });
    },
  );
  return giro;
};

const appIn = ({ page }: Pi) => page.locator("#app");

const notesIn = (pi: Pi) => appIn(pi).getByRole("textbox", { name: "Notes" });

const chatIn = ({ page }: Pi) => page.getByRole("textbox", { name: "Message" });

const question = (pi: Pi) => appIn(pi).getByRole("alertdialog", { name: "Save your changes?" });

const expectPage = async (pi: Pi, page: string) => {
  await expectEventually(async () => {
    const view = await pi.view();
    return view?.page;
  }, page);
};

const expectAddress = async (pi: Pi, href: string) => {
  await expectEventually(pi.address, href);
};

const openRegister = async (pi: Pi) => {
  await pi.mount("/accounts/all");
  await expectVisible(appIn(pi).getByText("Netflix"));
};

const startEditing = async (pi: Pi) => {
  await appIn(pi).getByText("Netflix").first().click();
  await notesIn(pi).fill("half written");
  await expectEventually(async () => {
    const view = await pi.view();
    return view?.unsaved;
  }, true);
};

for (const [name, width, height, chat, phone] of [
  ["a wide window", 1440, 900, true, false],
  ["a window the chat takes a part of", 1000, 800, true, true],
  ["a phone", 390, 844, false, true],
] as const) {
  test(`in ${name}, reeve fills its box and lays itself out by the box`, async ({ pi }) => {
    const { page } = pi;
    await seeded(pi);
    await page.setViewportSize({ width, height });
    await pi.mount();
    await page
      .getByRole("complementary", { name: "Chat" })
      .evaluate((aside: HTMLElement, shown) => {
        aside.hidden = !shown;
      }, chat);
    const app = appIn(pi);
    await expectVisible(app.getByText("Net worth"));
    const pages = app.getByRole("navigation", { name: "Pages" });
    await expectVisible(pages);
    const box = await app.boundingBox();
    const drawn = await app.locator(".reeve").boundingBox();
    expect(drawn).toEqual(box);
    expect(box?.width).toBe(chat ? width - 380 : width);
    await expectCount(app.getByRole("complementary", { name: "Sidebar" }), phone ? 0 : 1);

    await app.getByRole("link", { name: "Accounts" }).first().click();
    await app.getByText("Netflix").first().click();
    const panel = app.getByRole("region", { name: "Panel" });
    await expectVisible(panel);
    await expectEventually(async () => {
      const shown = await panel.boundingBox();
      return (
        shown !== null &&
        box !== null &&
        shown.x >= box.x &&
        shown.y >= box.y &&
        shown.x + shown.width <= box.x + box.width &&
        shown.y + shown.height <= box.y + box.height
      );
    }, true);
    expect(await page.evaluate(() => globalThis.pi.violations)).toEqual([]);
  });
}

test("Back and Forward are the host's, whoever presses them", async ({ pi }) => {
  const { page } = pi;
  await seeded(pi);
  await pi.mount();
  const app = appIn(pi);
  await app.getByRole("link", { name: "Budget" }).click();
  await expectAddress(pi, "/budget");
  await app.getByRole("link", { name: "Accounts" }).click();
  await expectAddress(pi, "/accounts/all");

  await app.getByRole("button", { name: "Go back" }).click();
  await expectAddress(pi, "/budget");
  await expectPage(pi, "Budget");
  expect(await page.evaluate(() => globalThis.pi.steps)).toEqual([-1]);
  await page.goForward();
  await expectPage(pi, "Register");
  await expectEventually(() => app.getByRole("button", { name: "Go forward" }).isDisabled(), true);

  await pi.goTo("/payees");
  await expectPage(pi, "Payees");
  await expectAddress(pi, "/payees");
  await page.goBack();
  await expectPage(pi, "Register");
  await expectAddress(pi, "/accounts/all");
});

test("links stay inside reeve, and the host's own links are its own", async ({ pi }) => {
  const { page } = pi;
  await pi.mount();
  await appIn(pi)
    .getByRole("link", { name: "Budget" })
    .click({ modifiers: ["ControlOrMeta"] });
  await expectAddress(pi, "/budget");
  const prevented = await page.getByRole("link", { name: "Pi link" }).evaluate((link) => {
    const click = new MouseEvent("click", { bubbles: true, cancelable: true });
    document.addEventListener("click", (event) => {
      event.preventDefault();
    });
    let byReeve = false;
    link.addEventListener("click", (event) => {
      byReeve = event.defaultPrevented;
    });
    link.dispatchEvent(click);
    return byReeve;
  });
  expect(prevented).toBe(false);
  await expectAddress(pi, "/budget");
});

test("unsaved edits are asked about before the host moves reeve, and its address waits", async ({
  pi,
}) => {
  const { page } = pi;
  await seeded(pi);
  await pi.mount("/budget");
  await appIn(pi).getByRole("link", { name: "Accounts" }).click();
  await startEditing(pi);

  await page.goBack();
  await expectVisible(question(pi));
  await expectAddress(pi, "/accounts/all");
  await appIn(pi).getByRole("button", { name: "Keep editing" }).click();
  await expectHidden(question(pi));
  await expectValues(notesIn(pi), ["half written"]);

  await pi.goTo("/payees");
  await expectVisible(question(pi));
  await expectAddress(pi, "/accounts/all");
  await appIn(pi).getByRole("button", { name: "Discard changes" }).click();
  await expectPage(pi, "Payees");
  await expectAddress(pi, "/payees");
  await page.goBack();
  await expectPage(pi, "Register");
});

test("typing and shortcuts stay with whoever has the focus", async ({ pi }) => {
  const { page } = pi;
  await seeded(pi);
  await openRegister(pi);
  const search = appIn(pi).getByRole("searchbox", { name: "Search transactions" });
  await search.click();
  await page.keyboard.type("hbspar?");
  await expectValues(search, ["hbspar?"]);
  await expectEventually(async () => {
    const view = await pi.view();
    return view?.search;
  }, "hbspar?");

  await chatIn(pi).click();
  await page.keyboard.type("hb/?n");
  await expectValues(chatIn(pi), ["hb/?n"]);
  await page.getByRole("button", { name: "Pi button" }).focus();
  await page.keyboard.press("b");
  await page.keyboard.press("?");
  await search.click();
  await search.fill("");
  await expectAddress(pi, "/accounts/all");
  await expectCount(appIn(pi).getByRole("dialog"), 0);

  await page.evaluate(() => {
    document.addEventListener("keydown", ({ defaultPrevented, key }) => {
      if (key === "k") {
        document.title = defaultPrevented ? "taken" : "left to Pi";
      }
    });
  });
  await page.keyboard.press("ControlOrMeta+k");
  expect(await page.title()).toBe("left to Pi");

  await appIn(pi).locator("footer").click();
  await page.keyboard.press("b");
  await expectPage(pi, "Budget");
  await page.keyboard.press("h");
  await expectPage(pi, "Home");
  await page.keyboard.press("/");
  await expectVisible(appIn(pi).getByRole("dialog", { name: "Search and commands" }));
});

test("a menu, a picker and a dialog work in the shadow root, and the host beside them", async ({
  pi,
}) => {
  const { page } = pi;
  await seeded(pi);
  await openRegister(pi);
  const app = appIn(pi);
  const accounts = app.getByRole("button", { name: /^Accounts shown/u });
  await accounts.focus();
  await page.keyboard.press("Enter");
  await expectVisible(app.getByRole("menu"));
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expectVisible(app.getByRole("button", { name: "Accounts shown: Cash" }));

  await accounts.click();
  await expectVisible(app.getByRole("menu"));
  await chatIn(pi).click();
  await expectCount(app.getByRole("menu"), 0);
  await page.keyboard.type("still mine");
  await expectValues(chatIn(pi), ["still mine"]);

  await app.getByRole("button", { name: "Shortcuts" }).click();
  const dialog = app.getByRole("dialog", { name: "Shortcuts" });
  await expectVisible(dialog);
  await chatIn(pi).click();
  await page.keyboard.type("!");
  await page.keyboard.press("Escape");
  await expectValues(chatIn(pi), ["still mine!"]);
  await expectVisible(dialog);
  await dialog.getByRole("button", { name: "Close" }).click();
  await expectCount(dialog, 0);

  await pi.goTo("/accounts/all");
  await app.getByText("Netflix").first().click();
  const category = app.getByRole("combobox", { name: "Category" });
  await category.click();
  await page.keyboard.type("Gen");
  await page.keyboard.press("Enter");
  await expectValues(category, ["General"]);
  await app.getByRole("button", { name: "Save" }).click();
  await expectHidden(notesIn(pi));
  await expectVisible(app.getByText("General", { exact: true }));
  expect(await page.evaluate(() => globalThis.pi.violations)).toEqual([]);
});

test("taken out of the page and put back, reeve is as it was left", async ({ pi }) => {
  const { page } = pi;
  await seeded(pi);
  await openRegister(pi);
  await startEditing(pi);
  const scroller = appIn(pi).locator('[data-slot="pane-page"] [data-slot="scroll-area-viewport"]');
  await scroller.evaluate((element) => {
    element.scrollTop = 120;
  });
  await pi.goTo("/budget");
  await expectVisible(question(pi));

  await page.evaluate(() => {
    globalThis.pi.element.remove();
  });
  await chatIn(pi).fill("the host is not held up");
  await expectCount(page.locator("[aria-hidden=true]"), 0);
  await page.evaluate(() => {
    document.querySelector("main")?.prepend(globalThis.pi.element);
  });
  await expectVisible(question(pi));
  await page.evaluate(() => {
    const { element } = globalThis.pi;
    const home = element.parentElement;
    element.remove();
    home?.prepend(element);
  });
  await expectVisible(question(pi));
  await appIn(pi).getByRole("button", { name: "Keep editing" }).click();
  await page.evaluate(() => {
    const { element } = globalThis.pi;
    const home = element.parentElement;
    element.remove();
    home?.prepend(element);
  });
  await expectValues(notesIn(pi), ["half written"]);
  await expectEventually(() => scroller.evaluate((element) => element.scrollTop), 120);
  await expectPage(pi, "Register");
});

test("the host hears what is on screen, can mark rows, and is asked for the steward", async ({
  pi,
}) => {
  const { page, run } = pi;
  const giro = await seeded(pi);
  await pi.mount();
  await expectPage(pi, "Home");
  const { rows } = await run("list_transactions", { account: giro.id, limit: 5 });
  const marked = rows.slice(1, 3).map(({ transactionId }) => transactionId);
  await pi.goTo(`/accounts/${giro.id}`);
  await page.evaluate((ids) => {
    globalThis.pi.reeve.select(ids);
  }, marked);
  await expectEventually(
    async () => {
      const view = await pi.view();
      return view === undefined ? null : { ...view, selected: [...view.selected].toSorted() };
    },
    {
      book: { id: "my-budget", name: "My Budget" },
      href: `/accounts/${giro.id}`,
      page: "Register",
      title: "Giro",
      account: { id: giro.id, name: "Giro" },
      selected: marked.toSorted(),
      pane: null,
      search: null,
      unsaved: false,
    },
  );
  await run("create_transaction", {
    account: giro.id,
    date: "2026-12-30",
    amount: -777,
    payee: "Written by an agent",
  });
  await expectVisible(appIn(pi).getByText("Written by an agent"));
  await appIn(pi).getByRole("button", { name: "Steward" }).click();
  expect(await page.evaluate(() => globalThis.pi.asks)).toEqual([null]);
});

test("another book opens without loading the page again", async ({ pi }) => {
  const { page, run } = pi;
  await seeded(pi);
  await run("create_book", { name: "Second" });
  await openRegister(pi);
  await appIn(pi).getByRole("button", { name: "Book: My Budget" }).click();
  await appIn(pi).getByRole("menuitemradio", { name: "Second" }).click();
  await expectVisible(appIn(pi).getByRole("button", { name: "Book: Second" }));
  await expectEventually(async () => {
    const view = await pi.view();
    return [view?.book?.name, view?.href];
  }, ["Second", "/"]);
  expect(await page.evaluate(() => globalThis.pi.views.length)).toBeGreaterThan(1);
});

test("the host's theme applies while reeve runs, and reeve offers and saves none", async ({
  pi,
}) => {
  const { page } = pi;
  await pi.mount("/settings/appearance");
  const app = appIn(pi);
  await expectVisible(app.getByText("from the app it is open in"));
  await expectCount(app.getByRole("button", { name: "Dark" }), 0);
  const look = () =>
    app.locator(".reeve").evaluate((box) => {
      const { backgroundColor, fontFamily } = getComputedStyle(box);
      return { backgroundColor, fontFamily };
    });
  await expectEventually(look, {
    backgroundColor: "rgb(251, 250, 247)",
    fontFamily: "Georgia, serif",
  });
  await page.evaluate(() => {
    document.documentElement.dataset.colorScheme = "dark";
    globalThis.pi.reeve.setTheme(
      {
        dark: { background: "var(--host-canvas)" },
        fonts: { sans: "monospace" },
        style: { frame: "flat", shell: "quiet" },
      },
      "dark",
    );
  });
  await expectEventually(look, { backgroundColor: "rgb(26, 23, 20)", fontFamily: "monospace" });
  await expectCount(app.getByRole("button", { name: "Go back" }), 0);
  await expectVisible(
    app
      .getByRole("complementary", { name: "Sidebar" })
      .getByRole("navigation", { name: "Utilities" }),
  );
  await expectEventually(
    () =>
      app
        .locator('[data-slot="page-frame"]')
        .evaluate((frame) => getComputedStyle(frame).borderTopWidth),
    "0px",
  );
  expect(await page.evaluate(() => localStorage.getItem("reeve:theme"))).toBeNull();
  expect(
    await page.getByRole("button", { name: "Pi button" }).evaluate((button) => {
      const { borderTopStyle } = getComputedStyle(button);
      return borderTopStyle;
    }),
  ).toBe("outset");

  await page.evaluate(() => globalThis.pi.reeve.close());
  await expectCount(app.locator("*"), 0);
});
