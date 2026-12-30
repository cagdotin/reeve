import { describe, expect, it } from "@effect/vitest";
import { ruleActivity } from "#testing/fixtures";
import { deletionOf } from "./deletion.ts";

const rent = ruleActivity("rent", { schedule: { id: "s", name: "Rent", completed: false } });

describe("deleting rules", () => {
  it("names the only rule, and says what stays", () => {
    const { consequence, ids, only, title } = deletionOf([ruleActivity("a")]);

    expect([title, ids, only?.id]).toEqual(["Delete this rule?", ["a"], "a"]);
    expect(consequence).toBe(
      "New and imported transactions stop getting its changes. Transactions it already changed stay as they are. You can undo this.",
    );
  });

  it("leaves a schedule's rule out, and says so", () => {
    const { consequence, ids, only, title } = deletionOf([
      ruleActivity("a"),
      rent,
      ruleActivity("b"),
    ]);

    expect([title, ids, only]).toEqual(["Delete 2 rules?", ["a", "b"], null]);
    expect(consequence).toContain(
      "1 belongs to a schedule and stays: deleting the schedule deletes its rule.",
    );
  });

  it("deletes nothing when every rule is a schedule's", () => {
    expect(deletionOf([rent])).toMatchObject({ title: "These rules stay", ids: [] });
  });
});
