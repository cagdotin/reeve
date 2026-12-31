import { CustomReport } from "@reeve/contract/catalog";
import type { SavedReport } from "@reeve/contract/catalog";
import { assert, describe, it } from "@effect/vitest";
import { Schema } from "effect";
import { AppRoute } from "#routes";
import {
  customExploration,
  graphOf,
  GRAPHS,
  newCustomReport,
  splitAllowed,
  staticMonths,
  toMonth,
  typeAllowed,
  withGraph,
  withMode,
} from "./custom-options.ts";
import type { CustomMeta } from "./custom-options.ts";

const { balanceType, groupBy, mode } = CustomReport.fields;

const Settings = Schema.Struct({
  mode,
  groupBy,
  balanceType,
  graphType: Schema.Literals([...GRAPHS.total, ...GRAPHS.time, "Unknown"]),
});

const fits = (settings: CustomMeta) => {
  const graph = graphOf(settings);

  assert.isTrue(splitAllowed(settings.mode, graph, settings.groupBy));
  assert.isTrue(typeAllowed(settings.mode, graph, settings.balanceType));
};

const saved: SavedReport = {
  id: "r1",
  name: "Food",
  createdAt: 0,
  definition: {
    version: 1,
    type: "custom",
    settings: { groupBy: "Payee" },
    scope: { accounts: { mode: "budgeted" } },
  },
};

describe("a custom report's choices", () => {
  it.prop("always fit the graph and the mode that was picked", [Settings], ([picked]) => {
    const settings = { ...newCustomReport(), ...picked };

    for (const next of [
      ...GRAPHS[settings.mode].map((graph) => withGraph(settings, graph)),
      withMode(settings, "total"),
      withMode(settings, "time"),
    ]) {
      fits({ ...settings, ...next });
    }
  });

  it("keep the split and type a graph allows, and the table through a change of mode", () => {
    const payees: CustomMeta = { ...newCustomReport(), groupBy: "Payee", balanceType: "Deposit" };

    assert.deepInclude(withGraph(payees, "DonutGraph"), {
      groupBy: "Payee",
      balanceType: "Deposit",
    });
    assert.deepInclude(withGraph(payees, "AreaGraph"), { groupBy: "Interval" });
    assert.deepInclude(withMode(payees, "time"), { graphType: "StackedBarGraph" });
    assert.deepInclude(withMode({ ...payees, graphType: "TableGraph" }, "time"), {
      graphType: "TableGraph",
    });
  });

  it("draw a graph the mode does not have as a table", () => {
    assert.strictEqual(graphOf({ mode: "time", graphType: "DonutGraph" }), "TableGraph");
  });

  it("end a static range on the month's last day, and offer months out of the usual ones", () => {
    assert.deepStrictEqual(toMonth("2024-02"), { endDate: "2024-02-29" });

    const months = staticMonths({ ...newCustomReport(), startDate: "2001-05-01" });

    assert.deepStrictEqual(months.at(-1), { value: "2001-05", label: "May 2001" });
  });
});

describe("exploring a custom report", () => {
  it("starts from the saved settings and scope, filled as the engine fills them", () => {
    const { dirty, scope, settings } = customExploration(AppRoute.ReportCustom(), saved);

    assert.isFalse(dirty);
    assert.deepStrictEqual(scope, { mode: "budgeted" });
    assert.deepInclude(settings, { groupBy: "Payee", showHiddenCategories: true });
  });

  it("follows the address, and ignores settings it cannot read", () => {
    const exploring = AppRoute.ReportCustom({
      search: { explore: { ...newCustomReport(), groupBy: "Tag" } },
    });

    const unreadable = AppRoute.ReportCustom({ search: { explore: { groupBy: 4 } } });
    const { dirty, settings } = customExploration(exploring, saved);

    assert.isTrue(dirty);
    assert.strictEqual(settings.groupBy, "Tag");
    assert.isFalse(customExploration(unreadable, saved).dirty);
  });
});
