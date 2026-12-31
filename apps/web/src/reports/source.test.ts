import type { SavedReportDefinition } from "@reeve/contract/catalog";
import { assert, describe, it } from "@effect/vitest";
import { dashboard, widget } from "#testing/fixtures";
import { placedWidget } from "./source.ts";

const definition: SavedReportDefinition = {
  version: 1,
  type: "net-worth",
  settings: { interval: "Yearly" },
  scope: { accounts: { mode: "all" } },
};

const config = {
  version: 1,
  title: "Investments",
  presentation: {},
  scope: { accounts: { mode: "fixed", value: { mode: "offbudget" } } },
} as const;

const placed = widget("net-worth-card", { definition, config });

const pages = [dashboard("Today"), dashboard("Money", { widgets: [placed] })];

describe("the widget a report page shows", () => {
  it("brings its own settings, name, accounts and dashboard", () => {
    assert.deepInclude(placedWidget(pages, "w", "net-worth"), {
      id: "w",
      name: "Investments",
      definition: { ...definition, scope: { accounts: { mode: "offbudget" } } },
      dashboard: { id: "Money", name: "Money" },
    });
  });

  it("is missing once removed, for another type of report, or when it cannot be read", () => {
    assert.isNull(placedWidget([], "w", "net-worth"));
    assert.isNull(placedWidget(pages, "w", "cash-flow"));
    const broken = { ...placed, availability: "unsupported" } as const;
    assert.isNull(placedWidget([dashboard("a", { widgets: [broken] })], "w", "net-worth"));
  });
});
