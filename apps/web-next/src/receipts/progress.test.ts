import { flowPaths } from "@reeve/ui-next/charts/geometry/spark";
import { describe, expect, it } from "vitest";
import { liveStatus, nextStep, pipelineFlow, statusWords } from "./progress.ts";

const format = (amount: number) => (amount / 100).toFixed(2);

const status = {
  itemsTotal: 0,
  adjustmentsTotal: 0,
  expectedTotal: 1000,
  difference: 0,
  balanced: true,
  paidAmount: 1000,
  matched: true,
  categorized: true,
  applied: true,
  lineCount: 2,
  unassignedLines: 0,
  uncategorizedLines: 0,
};

describe("nextStep", () => {
  it("says how far a receipt is off", () => {
    const step = nextStep({ ...status, balanced: false, difference: -120 }, 1000, format);
    expect(step).toMatchObject({ stage: "balance", label: "1.20 off" });
  });
  it("tells no lines from lines that miss", () => {
    const step = nextStep({ ...status, balanced: false, lineCount: 0 }, 1000, format);
    expect(step.label).toBe("No lines yet");
  });
  it("asks for a payment, or says what is left of one", () => {
    const off = { ...status, matched: false };
    expect(nextStep({ ...off, paidAmount: 0 }, 1000, format).label).toBe("Link a payment");
    expect(nextStep({ ...off, paidAmount: 400 }, 1000, format).label).toBe("6.00 left to link");
    expect(nextStep({ ...off, paidAmount: 1100 }, 1000, format).label).toBe("1.00 overpaid");
  });
  it("reads a refund by size: what is left of it, and what went over", () => {
    const off = { ...status, matched: false };
    expect(nextStep({ ...off, paidAmount: -200 }, -500, format).label).toBe("3.00 left to link");
    expect(nextStep({ ...off, paidAmount: -700 }, -500, format).label).toBe("2.00 overpaid");
  });
  it("calls a zero total an error to fix, whatever else is open", () => {
    for (const open of [{ balanced: false }, { matched: false }, { lineCount: 0 }]) {
      const step = nextStep({ ...status, ...open, paidAmount: 0 }, 0, format);
      expect(step.label).toBe("Total is zero");
      expect(step.detail).toContain("can't be zero");
    }
  });
  it("counts the lines to categorize", () => {
    const off = { ...status, categorized: false };
    expect(nextStep({ ...off, uncategorizedLines: 1 }, 1000, format).label).toBe(
      "Categorize 1 line",
    );
    expect(nextStep({ ...off, uncategorizedLines: 3 }, 1000, format).label).toBe(
      "Categorize 3 lines",
    );
  });
  it("goes on to applying, then finished", () => {
    expect(nextStep({ ...status, applied: false }, 1000, format).stage).toBe("apply");
    expect(nextStep(status, 1000, format).label).toBe("Finished");
  });
  it("stops at the first step left, whatever the later flags say", () => {
    const step = nextStep({ ...status, balanced: false, difference: 5 }, 1000, format);
    expect(step.stage).toBe("balance");
  });
});

describe("statusWords", () => {
  it("keeps the words of the four flags", () => {
    expect(statusWords({ ...status, matched: false, applied: false })).toEqual([
      "Balanced",
      "Unmatched",
      "Categorized",
      "Not applied",
    ]);
  });
});

describe("liveStatus", () => {
  const receipt = {
    total: 1000,
    lines: [{ id: "a", lineTotal: 1000 }],
    adjustments: [],
    payments: [],
    status,
  };

  it("follows what is being typed", () => {
    const live = liveStatus(receipt, { a: 880 });
    expect(live).toMatchObject({ balanced: false, difference: 120, expectedTotal: 880 });
  });
  it("reads as saved with nothing typed", () => {
    expect(liveStatus(receipt, {})).toMatchObject({ balanced: true, difference: 0 });
  });
});

describe("pipelineFlow", () => {
  const flow = pipelineFlow({ balance: 2, match: 3, categorize: 0, apply: 1, finished: 4 });
  it("passes on what each step does not keep", () => {
    expect(flow.map((each) => [each.stage, each.arriving, each.passing])).toEqual([
      ["balance", 10, 8],
      ["match", 8, 5],
      ["categorize", 5, 5],
      ["apply", 5, 4],
      ["finished", 4, 4],
    ]);
  });
  it("draws no waiting block where nothing waits", () => {
    const paths = flowPaths(flow);
    expect(paths.width).toBe(500);
    expect(paths.waiting).toHaveLength(3);
    expect(paths.passing.startsWith("M0,100")).toBe(true);
  });
  it("draws an empty flow without dividing by zero", () => {
    const empty = pipelineFlow({ balance: 0, match: 0, categorize: 0, apply: 0, finished: 0 });
    expect(flowPaths(empty).passing).not.toContain("NaN");
  });
});
