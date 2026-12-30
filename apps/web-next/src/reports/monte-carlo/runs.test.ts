import {
  monteCarloConfigFromMeta,
  rankSimulationsWorstFirst,
  runMonteCarloSimulation,
} from "@reeve/contract/monte-carlo";
import { assert, describe, it } from "@effect/vitest";
import { Schema } from "effect";
import { depletionText, outcomeText } from "./outcome.ts";
import { editPlan, PlanEdit } from "./plan.ts";
import type { Plan, PlanEditValue } from "./plan.ts";
import { runCashflow, runPotBalances, yearGroups } from "./run-charts.ts";
import { fundedYears, movedIn, runAmount, runRows } from "./run-detail.ts";
import { rankOf, runAt, runsPage } from "./runs.ts";

const small: Plan = { ...monteCarloConfigFromMeta(null), simulationCount: 1000 };

const apply = (plan: Plan, edit: PlanEditValue): Plan => ({ ...plan, ...editPlan(plan, edit) });

const edited = (...edits: readonly PlanEditValue[]) => {
  let plan = small;

  for (const edit of edits) {
    plan = apply(plan, edit);
  }

  return plan;
};

const simulate = (plan: Plan, captureRunDetail: number) =>
  runMonteCarloSimulation({
    ...plan,
    horizonYears: plan.targetAge - plan.currentAge,
    captureRunDetail,
  });

const plan = edited(
  PlanEdit.AddedIncome(),
  PlanEdit.ChangedIncome({ id: "income-1", change: { taxRate: 0.2, name: "Pension" } }),
  PlanEdit.AddedContribution(),
  PlanEdit.PickedSource({ id: "contribution-1", income: "income-1" }),
  PlanEdit.AddedPhase(),
  PlanEdit.ChangedPhase({ id: "phase-2", change: { annualWithdrawal: 9_000_000 } }),
);

const sum = (values: readonly number[]) => values.reduce((total, value) => total + value, 0);

const at = (series: readonly { readonly values: readonly number[] }[], year: number) =>
  sum(series.map(({ values }) => values[year] ?? 0));

describe("one simulated run", () => {
  const { runDetail = [] } = simulate(plan, 3);
  const rows = runRows({ runDetail });

  it("reads every year the engine sends", () => {
    assert.lengthOf(rows, 30);
    assert.isEmpty(runRows({}));
  });

  it("draws money in as the engine counts it, and each year's spending in one phase", () => {
    const { inflow, outflow } = runCashflow(rows, plan);
    const phases = outflow.filter(({ key }) => key.startsWith("phase"));

    assert.lengthOf(phases, 2);

    for (const [year, row] of rows.entries()) {
      assert.closeTo(at(inflow, year), row.withdrawal + row.income, 1);
      assert.closeTo(at(phases, year), -row.plannedSpending, 1);
      assert.lengthOf(
        phases.filter(({ values }) => values[year] !== 0),
        1,
      );
    }
  });

  it("stacks the pots to the year's end balance, and lists even empty ones", () => {
    const { groups, series } = runPotBalances(rows, plan);

    for (const [year, row] of rows.entries()) {
      assert.closeTo(at(series, year), row.endBalance, 1);
    }

    assert.deepStrictEqual(
      yearGroups(groups, 0, { zeros: true })[0]?.members.map(({ label }) => label),
      ["Surplus cash", "Pot 1"],
    );
  });

  it("names what moved, and leaves out what did not", () => {
    const { groups, outflow } = runCashflow(rows, plan);

    assert.includeMembers(
      outflow.map(({ label }) => label),
      ["Phase 1", "Phase 2", "Tax", "Contribution 1"],
    );
    assert.include(
      groups.flatMap(({ series }) => series.map(({ label }) => label)),
      "Pension",
    );

    const plain = edited(PlanEdit.ToggledSurplus({ keeps: false }));
    const { runDetail: quiet = [] } = simulate(plain, 0);

    assert.deepStrictEqual(
      runCashflow(runRows({ runDetail: quiet }), plain).groups.map(({ key }) => key),
      ["withdrawals", "spending"],
    );
  });

  it("numbers unnamed phases as the editor lists them", () => {
    const late = { id: "late", name: "", fromAge: 70, annualWithdrawal: 1 };

    const spendingPhases = [late, { ...late, id: "early", fromAge: null }];

    assert.deepStrictEqual(
      runCashflow([], { ...plan, spendingPhases }).outflow.map(({ label }) => label),
      ["Phase 2", "Phase 1"],
    );
  });

  it("counts money saved as paid in, and stops at the year it ran out", () => {
    const [first] = rows;

    assert.isDefined(first);

    const failed = { ...first, afterDepletion: true, surplusSaved: 40, contributions: 60 };

    assert.strictEqual(runAmount(failed, "contributions"), 100);
    assert.lengthOf(fundedYears([first, failed]), 1);
    assert.isTrue(movedIn(rows).income);
    assert.isFalse(movedIn(rows).fees);
  });
});

const Count = Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 130 }));

const Order = Schema.Literals(["worst-first", "best-first"]);

const runsOf = (count: number) => {
  const endingBalances = Array.from({ length: count }, (_, run) => (run % 3 === 0 ? 0 : run * 100));
  const depletionYearBySimulation = endingBalances.map((balance) => (balance === 0 ? 5 : -1));

  return {
    endingBalances,
    depletionYearBySimulation,
    totalWithdrawnBySimulation: endingBalances.map(() => 7),
    rankedRuns: rankSimulationsWorstFirst(
      Float64Array.from(endingBalances),
      Int32Array.from(depletionYearBySimulation),
    ),
  };
};

describe("the list of runs", () => {
  it.prop("shows every run once, a page at a time", [Count, Order], ([count, order]) => {
    const runs = runsOf(count);
    const { pages } = runsPage(runs, { page: 0, order, startAge: 60 });

    const listed = Array.from({ length: pages }, (_, page) =>
      runsPage(runs, { page, order, startAge: 60 }).rows.map(({ run }) => run),
    ).flat();

    assert.deepStrictEqual(
      listed,
      order === "worst-first" ? runs.rankedRuns : runs.rankedRuns.toReversed(),
    );
  });

  it.prop(
    "jumps to the run a percentile names, in either order",
    [Count, Order, Schema.Literals([0, 0.25, 0.5, 0.75, 1])],
    ([count, order, percentile]) => {
      const runs = runsOf(count);
      const { page, rank } = rankOf(percentile, count, order);
      const { rows } = runsPage(runs, { page, order, startAge: 60 });

      assert.strictEqual(
        rows.find((row) => row.rank === rank)?.run,
        runAt(runs.rankedRuns, percentile),
      );
    },
  );

  it("says how a run ended, and shows no balance for one that ran out", () => {
    const { rows, shown } = runsPage(runsOf(30), { page: 0, order: "worst-first", startAge: 60 });

    assert.strictEqual(shown, "Showing 1-20 of 30 runs");
    assert.deepInclude(rows[0], { outcome: "Ran out at age 64", ending: null, withdrawn: 7 });
    assert.deepInclude(rows.at(-1), { outcome: "Survived" });
  });
});

describe("the outcome", () => {
  const report = {
    successRate: 0.7462,
    horizonYears: 30,
    simulationCount: 1000,
    medianDepletionYear: 20,
    earliestDepletionYear: 9,
    latestDepletionYear: 30,
    depletionHistogram: [
      { year: 9, count: 200 },
      { year: 30, count: 54 },
    ],
  };

  it("says how often the plan lasted, and when it did not", () => {
    assert.deepInclude(outcomeText(report, 60), {
      success: "74.6%",
      depletion: "25.4%",
      standing: "doubtful",
      typicalFailure: "Age 79",
      summary: "In 74.6% of 1000 simulated scenarios, your pot lasted until age 90.",
    });

    const text = depletionText(report, 60);

    assert.include(text?.about, "Only the 254 of 1000 scenarios");
    assert.include(text?.ages, "ran out at age 68");
    assert.include(text?.ages, "lasted until age 89");
  });

  it("has nothing to tell of a plan that never failed", () => {
    assert.isNull(depletionText({ ...report, depletionHistogram: [] }, 60));
  });
});
