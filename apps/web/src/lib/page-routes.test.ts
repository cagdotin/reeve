import { describe, expect, it } from "vitest";

const sources = new Map(
  Object.entries(
    import.meta.glob<string>("../routes/*.tsx", { query: "?raw", import: "default", eager: true }),
  ).map(([path, text]) => [path.replace(/^\.\.\/routes\//u, ""), text]),
);

const shell = Object.values(
  import.meta.glob<string>("../components/reports/report-shell.tsx", {
    query: "?raw",
    import: "default",
    eager: true,
  }),
).join("");

const NOT_PAGES = new Set([
  "__root.tsx",
  "accounts.index.tsx",
  "settings.index.tsx",
  "reports.library.tsx",
]);

const PHONE_SWITCHES = ["accounts.$account.tsx", "budget.index.tsx", "docs.$.tsx"];

const files = [...sources.keys()].toSorted();

const source = (file: string) => sources.get(file) ?? "";

const pages = files.filter((file) => !NOT_PAGES.has(file));

describe("a route's page", () => {
  it("finds the routes", () => {
    expect(pages.length).toBeGreaterThan(25);
  });

  it("renders through Page, or through ReportShell, which does", () => {
    const skipped = pages.filter((file) => !/<(?:Page|ReportShell)[\s>]/u.test(source(file)));
    expect(skipped).toEqual([]);
    expect(shell).toMatch(/<Page[\s>]/u);
  });

  it("names the report shown in the report selector on every page under Reports", () => {
    const reports = pages.filter((file) => file.startsWith("reports."));
    expect(reports.length).toBeGreaterThan(10);
    expect(
      reports.filter((file) => !/<ReportShell[\s>]|<ReportSelector[\s>]/u.test(source(file))),
    ).toEqual([]);
  });

  it("leaves main and its width to Page", () => {
    expect(files.filter((file) => /<main[\s>]|data-bleed/u.test(source(file)))).toEqual([]);
  });

  it("switches to a phone component only where docs/rules/shell.md's three routes do", () => {
    expect(files.filter((file) => source(file).includes("useIsMobile("))).toEqual(PHONE_SWITCHES);
  });
});
