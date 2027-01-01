import { describe, expect, it } from "vitest";
import { changeIn, sealOfYes } from "./approval-gate.ts";

const INPUT = { book: "home", ids: ["t1"] };

const ASKED = {
  change: JSON.stringify(["delete_transactions", INPUT]),
  preview: { title: "Delete", details: [], seal: "seal-1" },
};

const YES = { status: "resolved", result: { allow: true } };

describe("what counts as approved", () => {
  it("is a person's yes to exactly this change", () => {
    expect(sealOfYes(ASKED, YES, "delete_transactions", INPUT)).toBe("seal-1");
  });

  it.each([
    ["nobody answered", ASKED, undefined],
    ["the person said no", ASKED, { status: "resolved", result: { allow: false } }],
    ["it expired", ASKED, { status: "expired" }],
    ["it was asked about another change", { ...ASKED, change: "[]" }, YES],
  ])("is nothing when %s", (_why, asked, settled) => {
    expect(sealOfYes(asked, settled, "delete_transactions", INPUT)).toBeNull();
  });

  it.each(["", "{", "null", "[]", '{"operation":"delete_payees"}', '{"operation":1,"input":{}}'])(
    "blocks a call whose arguments are %j",
    (given) => {
      expect(changeIn(given)).toHaveProperty("block");
    },
  );
});
