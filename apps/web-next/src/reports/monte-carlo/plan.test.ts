import { monteCarloConfigFromMeta } from "@reeve/contract/monte-carlo";
import { assert, describe, it } from "@effect/vitest";
import { Schema } from "effect";
import { editPlan, phaseEnd, PlanEdit, potLabel, withBalances } from "./plan.ts";
import type { Plan, PlanEditValue } from "./plan.ts";

const start = monteCarloConfigFromMeta(null);

const apply = (plan: Plan, edit: PlanEditValue): Plan => ({ ...plan, ...editPlan(plan, edit) });

const after = (...edits: readonly PlanEditValue[]) => {
  let plan = start;

  for (const edit of edits) {
    plan = apply(plan, edit);
  }

  return plan;
};

const pick = (entries: readonly { readonly id: string }[], at: number) =>
  entries[at % Math.max(1, entries.length)]?.id ?? "none";

const Steps = Schema.Array(
  Schema.Struct({
    kind: Schema.Literals([
      "add-pot",
      "remove-pot",
      "surplus",
      "no-surplus",
      "add-income",
      "remove-income",
      "add-contribution",
      "source",
      "add-phase",
      "remove-phase",
      "add-band",
      "remove-band",
    ]),
    at: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 9 })),
  }),
);

const editFor = (plan: Plan, { at, kind }: (typeof Steps.Type)[number]): PlanEditValue =>
  ({
    "add-pot": () => PlanEdit.AddedPot(),
    "remove-pot": () => PlanEdit.RemovedPot({ id: pick(plan.pots, at) }),
    surplus: () => PlanEdit.ToggledSurplus({ keeps: true }),
    "no-surplus": () => PlanEdit.ToggledSurplus({ keeps: false }),
    "add-income": () => PlanEdit.AddedIncome(),
    "remove-income": () => PlanEdit.RemovedIncome({ id: pick(plan.incomeStreams, at) }),
    "add-contribution": () => PlanEdit.AddedContribution(),
    source: () =>
      PlanEdit.PickedSource({
        id: pick(plan.contributions, at),
        income: plan.incomeStreams[at]?.id ?? null,
      }),
    "add-phase": () => PlanEdit.AddedPhase(),
    "remove-phase": () => PlanEdit.RemovedPhase({ id: pick(plan.spendingPhases, at) }),
    "add-band": () => PlanEdit.AddedBand(),
    "remove-band": () => PlanEdit.RemovedBand({ id: pick(plan.taxBands, at) }),
  })[kind]();

describe("editing a plan", () => {
  it.prop("never repeats an id or leaves money going to or from nowhere", [Steps], ([steps]) => {
    let plan = start;

    for (const step of steps) {
      plan = apply(plan, editFor(plan, step));

      for (const entries of [
        plan.pots,
        plan.incomeStreams,
        plan.contributions,
        plan.spendingPhases,
        plan.taxBands,
      ]) {
        assert.strictEqual(new Set(entries.map(({ id }) => id)).size, entries.length);
      }

      for (const { beforeTax, potId, sourceIncomeStreamId } of plan.contributions) {
        assert.isTrue(plan.pots.some(({ id }) => id === potId));
        assert.isTrue(
          sourceIncomeStreamId === null
            ? !beforeTax
            : plan.incomeStreams.some(({ id }) => id === sourceIncomeStreamId),
        );
      }

      assert.isAtMost(plan.pots.filter(({ isSurplus }) => isSurplus).length, 1);
    }
  });

  it("drops the surplus pot with what is paid into it, and keeps one pot to spend from", () => {
    const plan = after(
      PlanEdit.AddedContribution(),
      PlanEdit.ChangedContribution({ id: "contribution-1", change: { potId: "surplus-pot" } }),
      PlanEdit.ToggledSurplus({ keeps: false }),
    );

    assert.deepStrictEqual(
      plan.pots.map(({ id }) => id),
      ["pot-1"],
    );
    assert.isEmpty(plan.contributions);
  });

  it("fills a preset's returns, and starts a custom mix from the preset", () => {
    const all = after(PlanEdit.PickedAllocation({ id: "pot-1", preset: "equity-80" }));

    const mixed = apply(all, PlanEdit.PickedAllocation({ id: "pot-1", preset: "custom-mix" }));

    assert.deepInclude(all.pots[1], { expectedReturnMean: 0.065, returnStdDev: 0.12 });
    assert.deepInclude(mixed.pots[1], { allocationStocks: 0.8, allocationBonds: 0.2 });
  });

  it("starts the next phase ten years on, and says when each ends", () => {
    const plan = after(PlanEdit.AddedPhase(), PlanEdit.AddedPhase());

    assert.deepStrictEqual(
      plan.spendingPhases.map(({ fromAge }) => fromAge),
      [null, 70, 80],
    );
    assert.deepStrictEqual(
      plan.spendingPhases.map(({ id }) => phaseEnd(plan, id)),
      ["Age 69", "Age 79", "Onwards"],
    );
  });

  it("names pots as the simulation does", () => {
    const { pots } = after(PlanEdit.AddedPot());

    assert.deepStrictEqual(
      pots.map((_, index) => potLabel(pots, index)),
      ["Surplus cash", "Pot 1", "Pot 2"],
    );
  });

  it("shows a linked pot at its account's balance, and only a linked one", () => {
    const { pots } = after(
      PlanEdit.AddedPot(),
      PlanEdit.ChangedPot({ id: "pot-1", change: { accountId: "a" } }),
    );

    const simulated = pots.map((pot) => ({ ...pot, startingBalance: 12_345 }));

    assert.deepStrictEqual(
      withBalances(pots, simulated).map(({ startingBalance }) => startingBalance),
      [0, 12_345, 50_000_000],
    );
    assert.deepStrictEqual(withBalances(pots, null), pots);
  });
});
