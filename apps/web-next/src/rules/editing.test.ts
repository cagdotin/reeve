import { RuleField, RuleOp, RuleSetField } from "@reeve/contract/catalog";
import { describe, expect, it } from "@effect/vitest";
import { ruleActivity } from "#testing/fixtures";
import {
  fieldsOf,
  isEdited,
  matchingText,
  modeOf,
  newCategory,
  openedRule,
  savingText,
  scopedText,
  unfilledCondition,
  withField,
  withMode,
  withOp,
  withSetField,
} from "./editing.ts";
import type { SetAction } from "./editing.ts";
import { listedTexts } from "./listed-texts.ts";
import { opsFor } from "./model.ts";

const setCategory: SetAction = { op: "set", field: "category", value: "food" };

describe("the editor's draft", () => {
  it("opens with an empty condition and action, and says when something changed", () => {
    const opened = openedRule({});

    expect(fieldsOf(opened)).toEqual({
      stage: "default",
      conditionsOp: "and",
      conditions: [{ field: "payee", op: "is", value: null }],
      actions: [{ op: "set", field: "category", value: null }],
    });
    expect(isEdited(opened, {})).toBe(false);
    expect(isEdited({ ...opened, stage: "pre" }, {})).toBe(true);
    expect(isEdited({ ...opened, conditions: [] }, {})).toBe(true);
  });

  it("opens a saved rule unchanged", () => {
    const rule = ruleActivity("a");

    expect(isEdited(openedRule(rule), rule)).toBe(false);
  });
});

describe("changing a condition", () => {
  it.prop(
    "a field always ends on an operator it offers",
    [RuleField, RuleField, RuleOp],
    ([from, to, op]) => {
      const next = withField({ field: from, op, value: "x" }, to);

      expect(opsFor(to)).toContain(next.op);
      expect(next.field).toBe(to);
    },
  );

  it("keeps the operator when the new field has it, and clears the value", () => {
    expect(withField({ field: "payee", op: "oneOf", value: ["a"] }, "category")).toEqual({
      field: "category",
      op: "oneOf",
      value: [],
    });
    expect(withField({ field: "notes", op: "contains", value: "x" }, "amount")).toEqual({
      field: "amount",
      op: "is",
      value: 0,
    });
    expect(withOp({ field: "amount", op: "is", value: 5 }, "isbetween").value).toEqual({
      num1: 0,
      num2: 0,
    });
    expect(withOp({ field: "account", op: "is", value: "a" }, "onBudget").value).toBeNull();
  });

  it("says what an empty choice matches", () => {
    expect(unfilledCondition([{ field: "payee", op: "is", value: null }])).toBe(
      '"Nothing" matches every transaction with no payee. Choose one to narrow it.',
    );
    expect(unfilledCondition([{ field: "payee", op: "is", value: "a" }])).toBeNull();
  });

  it("reads several texts from commas", () => {
    expect(listedTexts(" one, ,two,")).toEqual(["one", "two"]);
  });
});

describe("changing an action", () => {
  it.prop("keeps its split line when its field changes", [RuleSetField], ([field]) => {
    expect(withSetField({ ...setCategory, splitIndex: 2 }, field).splitIndex).toBe(2);
    expect("splitIndex" in withSetField(setCategory, field)).toBe(false);
  });

  it("is a value, a template or a formula, one at a time", () => {
    const template = withMode(setCategory, "template");
    const formula = withMode({ ...template, template: "{{notes}}" }, "formula");

    expect([modeOf(setCategory), modeOf(template), modeOf(formula)]).toEqual([
      "value",
      "template",
      "formula",
    ]);
    expect(formula.formula).toBe("=");
    expect("template" in formula).toBe(false);
    expect(withMode(formula, "value")).toEqual(setCategory);
  });
});

describe("what saving does", () => {
  it("recategorizes only for a category the rule did not have", () => {
    const rule = ruleActivity("a");

    expect(newCategory({}, [setCategory])).toBe("food");
    expect(newCategory(rule, [setCategory])).toBeNull();
    expect(newCategory(rule, [{ ...setCategory, value: "bills" }])).toBe("bills");
    expect(newCategory(rule, [{ ...setCategory, template: "x" }])).toBeNull();
  });

  it("counts in words", () => {
    expect(matchingText(0)).toBe("No existing transaction matches.");
    expect(matchingText(1)).toBe("1 existing transaction matches.");
    expect(matchingText(3)).toBe("3 existing transactions match.");
    expect(savingText({ total: 3, recategorizes: 0 }, "Food")).toBeNull();
    expect(savingText({ total: 3, recategorizes: 3 }, "Food")).toBe(
      "Saving will set Food on 3 existing transactions.",
    );
    expect(savingText({ total: 3, recategorizes: 1 }, "Food")).toBe(
      "Saving will set Food on 1 of them.",
    );
    expect(scopedText({ total: 2, count: 2 }, "Checking")).toBe("All on Checking.");
    expect(scopedText({ total: 2, count: 1 }, "Checking")).toBe("1 of them on Checking.");
  });
});
