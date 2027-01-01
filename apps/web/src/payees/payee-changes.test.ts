import { assert, describe, it } from "@effect/vitest";
import { idOf, payee, payeeActivity } from "#testing/fixtures";
import { deletionOf } from "./deletion.ts";
import { describeMerge, planMerge } from "./merge-plan.ts";
import { draftOf, isEdited, planSave } from "./save-plan.ts";

const everyone = [payee("Bila"), payee("Billa", { transactionCount: 4 })];

const bila = payeeActivity("Bila");

const plan = (name: string, merging = false) =>
  planSave({ draft: { ...draftOf(bila), name }, payee: bila, everyone, merging });

describe("saving a payee", () => {
  it("counts a name, a description or learning as an edit, and nothing else", () => {
    const draft = draftOf(bila);
    assert.isFalse(isEdited(draft, bila));
    assert.isFalse(isEdited({ ...draft, follow: false }, bila));
    assert.isTrue(isEdited({ ...draft, name: "Bil" }, bila));
    assert.isTrue(isEdited({ ...draft, learn: false }, bila));
  });

  it("follows later imports only when the name changes", () => {
    assert.deepInclude(plan("Bila"), { kind: "update", renameImports: false });
    assert.deepInclude(plan(" Bill "), { kind: "update", name: "Bill", renameImports: true });
  });

  it("merges into a namesake only from its own button", () => {
    assert.deepStrictEqual(plan("billa"), {
      kind: "refuse",
      reason: "Merging into Billa takes its own button in the form.",
    });
    assert.deepInclude(plan("billa", true), {
      kind: "merge",
      target: idOf("Billa"),
      merge: idOf("Bila"),
    });
  });

  it("refuses an empty name, and a new payee under a taken one", () => {
    const draft = { ...draftOf(null), name: "BILLA" };
    assert.strictEqual(plan("  ").kind, "refuse");
    assert.deepStrictEqual(planSave({ draft, payee: null, everyone, merging: true }), {
      kind: "refuse",
      reason: "There is already a payee named Billa.",
    });
  });
});

describe("merging payees that look like one", () => {
  const [spar, dankt] = [payee("Spar"), payee("Spar Dankt")];
  const book = [spar, dankt, payee("Interspar")];
  const choose = (text: string) =>
    planMerge({ everyone: book, included: [spar, dankt], kept: spar, text });
  it("keeps the chosen payee, renames it, or joins another", () => {
    assert.deepInclude(choose("Spar"), {
      merge: [idOf("Spar Dankt")],
      rename: null,
      outside: false,
    });
    assert.deepInclude(choose("SPAR AG"), { merge: [idOf("Spar Dankt")], rename: "SPAR AG" });
    assert.deepInclude(choose("interspar"), {
      merge: [idOf("Spar"), idOf("Spar Dankt")],
      outside: true,
    });
  });

  it("says which of the three it does", () => {
    assert.deepStrictEqual(
      ["Spar", "SPAR AG", "Interspar"].map((text) => describeMerge(choose(text), spar)),
      [
        "Pick any payee, or type a new name.",
        "Spar is renamed SPAR AG.",
        "All of them join Interspar, a payee you already have.",
      ],
    );
  });
});

describe("deleting payees", () => {
  it("counts transactions across the whole book, and what happens to rules", () => {
    const billa = payeeActivity("Billa", { transactionCount: 1, ruleCount: 1 });
    const { blocked, consequence, title } = deletionOf([billa], everyone);
    assert.isFalse(blocked);
    assert.strictEqual(title, "Delete Billa?");
    assert.strictEqual(
      consequence,
      "4 transactions on every account will have no payee. 1 rule naming it will be deleted, or lose it from a list of payees. You can undo this.",
    );
  });

  it("is blocked while a schedule uses one of them", () => {
    const rent = payeeActivity("Landlord", { scheduled: true });
    assert.deepInclude(deletionOf([bila, rent], everyone), {
      title: "Delete 2 payees?",
      blocked: true,
      consequence: "Landlord is used by a schedule. Change the schedule first.",
    });
  });
});
