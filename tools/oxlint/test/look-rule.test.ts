// @effect-diagnostics nodeBuiltinImport:off -- These tests create temporary source fixtures and run the real oxlint binary against them.
import path from "node:path";

import { describe } from "vitest";

import { lintFixtureTests } from "./oxlint-fixture-batch.ts";

const plugin = path.resolve(import.meta.dirname, "../fence/oxlint-plugin-look.ts");

const app = "apps/web/src";

describe("look rules", () => {
  const lintTest = lintFixtureTests({
    name: "look",
    plugin,
    fixtureFolder: "look-fixtures",
    rules: {
      "look/shared-buttons": "error",
      "look/shared-hover": "error",
      "look/shared-surfaces": "error",
      "look/token-colors": "error",
      "look/type-scale": "error",
    },
  });

  lintTest("refuses a button drawn by hand", (fixture) => {
    fixture(app, 'h.button.class("flex");').rejects("This draws a button by hand");
    fixture(app, 'Pressable(h, "row", "flex");').passes();
    fixture(app, "dialog.button(h.div);").passes();
    fixture("packages/ui/src", 'h.button.class("flex");').passes();
  });

  lintTest("refuses a box or a row drawn by hand", (fixture) => {
    for (const source of [
      'h.div.class("rounded-lg border bg-card p-3");',
      'h.div.class("border rounded-[10px]");',
      'h.div.class(cn("rounded-md p-2", "border"));',
      "h.div.class(`border rounded-xl`);",
    ]) {
      fixture(app, source).rejects("This box draws its own border");
    }

    fixture(app, 'h.li.class("rounded-md border-b py-2 last:border-b-0");').rejects(
      "This row has a bottom border",
    );

    for (const source of [
      'h.div.class(surfaceClass("card", "p-3"));',
      'h.li.class("border-b py-2 last:border-b-0");',
      'h.div.class("rounded-full bg-info");',
      'h.div.class("border-t rounded-none");',
      'const label = "border control";',
    ]) {
      fixture(app, source).passes();
    }

    fixture("packages/ui/src", 'h.div.class("rounded-lg border");').passes();
  });

  lintTest("refuses a hover of its own", (fixture) => {
    for (const source of [
      'h.a.class("hover:bg-muted/50");',
      'h.a.class("md:hover:bg-secondary");',
      'h.a.class("hover:brightness-95");',
      'h.a.class("hover:border-foreground");',
    ]) {
      fixture(app, source).rejects("answers the pointer in a way of its own");
    }

    for (const source of [
      'h.a.class("hover:bg-row-hover");',
      'h.a.class("hover:bg-accent hover:text-foreground");',
      'h.a.class("hover:underline");',
      'h.a.class("bg-muted/50");',
    ]) {
      fixture(app, source).passes();
    }
  });

  lintTest("refuses a color that is not a token", (fixture) => {
    for (const source of [
      'h.div.class("bg-[#7b84e0]");',
      'h.div.class("dark:text-red-500");',
      'h.div.class("border-[rgb(0_0_0/10%)]");',
      'h.div.class("bg-emerald-500/20");',
    ]) {
      fixture(app, source).rejects("names a color of its own");
    }

    for (const source of [
      'h.div.class("bg-info text-muted-foreground");',
      'h.div.class("bg-(--chart-3)");',
      'h.div.class("w-[42px]");',
    ]) {
      fixture(app, source).passes();
    }
  });

  lintTest("refuses a size outside the type scale", (fixture) => {
    fixture(app, 'h.div.class("text-[13px]");').rejects("sets a size outside the type scale");
    fixture(app, 'h.div.class("max-sm:text-[0.8rem]");').rejects(
      "sets a size outside the type scale",
    );
    fixture(app, 'h.div.class("text-2xs");').passes();
    fixture(app, 'h.div.class("text-md");').passes();
  });
});
