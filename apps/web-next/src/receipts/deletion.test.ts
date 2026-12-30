import { describe, expect, it } from "vitest";
import { deleteConsequences } from "./deletion.ts";

describe("deleteConsequences", () => {
  it("says an applied transaction keeps its split", () => {
    const text = deleteConsequences({ photoCount: 2, paymentCount: 1, applied: true }).join(" ");
    expect(text).toContain("keeps the split");
    expect(text).toContain("2 photos");
    expect(text).toContain("undo");
  });
  it("says a linked transaction stays as it is", () => {
    const text = deleteConsequences({ photoCount: 0, paymentCount: 2, applied: false }).join(" ");
    expect(text).toContain("2 transactions");
    expect(text).toContain("stay as they are");
  });
  it("says the ledger does not change with nothing linked", () => {
    const text = deleteConsequences({ photoCount: 0, paymentCount: 0, applied: false }).join(" ");
    expect(text).toContain("the ledger does not change");
  });
});
