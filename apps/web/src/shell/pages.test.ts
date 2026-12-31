import { assert, describe, it } from "@effect/vitest";

const sources = new Map(
  Object.entries(
    import.meta.glob<string>("../**/*.ts", { query: "?raw", import: "default", eager: true }),
  ).filter(([file]) => !file.endsWith(".test.ts")),
);

const source = (file: string) => sources.get(file) ?? "";

const pages = [...source("../pages.ts").matchAll(/import\("#(?<file>[^"]+)"\)/gu)].map(
  ({ groups }) => `../${groups?.file}.ts`,
);

const without = (files: readonly string[], text: RegExp) =>
  files.filter((file) => !text.test(source(file)));

const holding = (text: RegExp) =>
  [...sources.keys()].filter((file) => text.test(source(file))).toSorted();

describe("a page", () => {
  it("is found by its route", () => {
    assert.isAbove(pages.length, 25);
    assert.deepStrictEqual(
      pages.filter((file) => source(file) === ""),
      [],
    );
  });

  it("renders through Page, or through ReportShell, which does", () => {
    const direct = pages.filter((file) => file !== "../budget/components/BudgetPage.ts");
    assert.deepStrictEqual(without(direct, /(?<!\w)(?:Page|ReportShell)\(h,/u), []);
    assert.match(source("../budget/components/BudgetPage.ts"), /BudgetMonths/u);
    assert.match(source("../budget/components/BudgetMonths.ts"), /(?<!\w)Page\(h,/u);
    assert.match(source("../reports/components/ReportShell.ts"), /(?<!\w)Page\(h,/u);
  });

  it("names its report beside the way back to All reports, on every page under Reports", () => {
    const reports = pages.filter(
      (file) =>
        /^\.\.\/(?:reports|items)\//u.test(file) && file !== "../reports/components/ReportsPage.ts",
    );
    assert.isAbove(reports.length, 10);
    assert.deepStrictEqual(without(reports, /(?:ReportShell|ReportName)\(h,/u), []);
  });
  it("leaves main and its width to Page", () => {
    assert.deepStrictEqual(holding(/\bh\.main\b/u), ["./components/Page.ts"]);
  });
  it("switches to a phone component only where docs/rules/shell.md says", () => {
    assert.deepStrictEqual(holding(/\bScreen\b(?=.*from "#shell\/components\/Screen")/u), [
      "../App.ts",
      "../budget/components/BudgetMonths.ts",
      "../docs/components/DocsPage.ts",
      "../pane/components/PaneDock.ts",
      "../register/components/register-page.ts",
      "../targets/components/TargetEditor.ts",
    ]);
  });
});
