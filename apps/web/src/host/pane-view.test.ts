import { assert, describe, it } from "@effect/vitest";
import { PayeeRequestSchema } from "#payees/request";
import { ForecastRequestSchema } from "#reports/request";
import { TransactionRequestSchema } from "#register/request";
import { payeeActivity, registerRow } from "#testing/fixtures";
import { paneView } from "./pane-view.ts";

describe("what a host hears about the pane", () => {
  it("names what is open and its id, and never what is written in it", () => {
    const row = registerRow("a", { notes: "private" });
    assert.deepStrictEqual(paneView(TransactionRequestSchema.Editing({ row })), {
      kind: "transaction",
      id: row.transactionId,
    });
    const payee = payeeActivity("Grocer");
    assert.deepStrictEqual(paneView(PayeeRequestSchema.Editing({ payee })), {
      kind: "payee",
      id: payee.id,
    });
    assert.deepStrictEqual(paneView(ForecastRequestSchema.EditingSchedule({ schedule: "s1" })), {
      kind: "schedule",
      id: "s1",
    });
    assert.deepStrictEqual(paneView(PayeeRequestSchema.Creating()), { kind: "creating", id: null });
    assert.isNull(paneView(null));
  });
});
