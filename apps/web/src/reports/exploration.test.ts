import type { AccountScope } from "@reeve/contract/catalog";
import { assert, describe, it } from "@effect/vitest";
import { Schema } from "effect";
import { AppRoute } from "#routes";
import { explorationOf, exploredSearch } from "./exploration.ts";
import type { ReportRouteValue, ReportSpec } from "./exploration.ts";
import { exploredScopeTitle, reportScope, scopeLabel } from "./scope.ts";
import { CashFlowSettings } from "./settings.ts";
import type { CashFlowMeta } from "./settings.ts";
import { ReportSource } from "./source.ts";

const spec: ReportSpec<CashFlowMeta> = {
  title: "Cash Flow",
  type: "cash-flow",
  schema: CashFlowSettings,
  defaults: () => ({ showBalance: true, conditionsOp: "and" }),
  held: (definition) => (definition.type === "cash-flow" ? definition.settings : null),
};

const saved = ReportSource.Report({
  id: "r1",
  name: "Salary months",
  definition: {
    version: 1,
    type: "cash-flow",
    settings: { showBalance: false },
    scope: { accounts: { mode: "budgeted" } },
  },
});

const at = (search: ReportRouteValue["search"] = {}) => AppRoute.ReportCashFlow({ search });

describe("a report's exploration", () => {
  it("starts from the defaults, or from the saved report over them", () => {
    const fresh = explorationOf(spec, { route: at(), saved: null });
    const kept = explorationOf(spec, { route: at(), saved });
    assert.deepInclude(fresh, { name: "Cash Flow", dirty: false, scope: { mode: "all" } });
    assert.isTrue(fresh.settings.showBalance);
    assert.deepInclude(kept, { name: "Salary months", dirty: false });
    assert.deepInclude(kept, { scope: { mode: "budgeted" }, explored: null });
    assert.deepStrictEqual(kept.unnamed, { showBalance: false, conditionsOp: "and" });
  });

  it("follows the address, and drops settings it cannot read", () => {
    const explore = { showBalance: true, conditionsOp: "or", name: "Mine" };
    const explored = explorationOf(spec, { route: at({ explore }), saved });
    const broken = explorationOf(spec, { route: at({ explore: { showBalance: 4 } }), saved });
    assert.deepInclude(explored, { name: "Mine", dirty: true });
    assert.strictEqual(explored.settings.conditionsOp, "or");
    assert.isFalse(broken.dirty);
    assert.isFalse(broken.settings.showBalance);
  });

  it.prop(
    "keeps the address clean once every change is undone",
    [Schema.Boolean, Schema.Literals(["and", "or"])],
    ([showBalance, conditionsOp]) => {
      const start = explorationOf(spec, { route: at(), saved });
      const changed = exploredSearch(start, { showBalance, conditionsOp });
      const there = explorationOf(spec, { route: at({ explore: changed }), saved });
      const back = exploredSearch(there, { showBalance: false, conditionsOp: "and" });
      assert.strictEqual(there.dirty, changed !== undefined);
      assert.strictEqual(there.settings.showBalance, showBalance);
      assert.isUndefined(back);
    },
  );
});

const opened = (scope: AccountScope, kept?: AccountScope) => reportScope(scope, kept);

describe("a report's accounts", () => {
  const accounts = [
    { id: "a", name: "Checking" },
    { id: "b", name: "Visa" },
  ];
  const label = (ids: readonly [string, ...string[]]) =>
    scopeLabel({ mode: "selected", ids }, accounts);
  it("say when the widget's differ from the saved report's", () => {
    const offBudget = { mode: "offbudget" } as const;
    assert.deepStrictEqual(opened(offBudget), {
      scope: offBudget,
      explored: offBudget,
    });
    assert.isNull(opened({ mode: "all" }).explored);
    assert.isNull(opened(offBudget, offBudget).explored);
    assert.strictEqual(
      exploredScopeTitle(offBudget, accounts),
      "Showing off-budget accounts from the widget",
    );
  });

  it("are named while there are two, and counted after or when one is unknown", () => {
    assert.strictEqual(label(["a", "b"]), "Checking and Visa");
    assert.strictEqual(label(["a", "gone"]), "2 accounts");
    assert.strictEqual(label(["gone"]), "1 account");
  });
});
