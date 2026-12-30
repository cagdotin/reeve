import { assert, describe, it } from "@effect/vitest";
import { formulaText, withNewQuery, withoutQuery, withQuery } from "./formula.ts";

describe("a formula", () => {
  it("shows any kind of result", () => {
    assert.strictEqual(formulaText(1234.567), "1,234.57");
    assert.strictEqual(formulaText(false), "false");
    assert.strictEqual(formulaText("ok"), "ok");
    assert.strictEqual(formulaText(null), "—");
  });

  it("adds a query under a trimmed new name only", () => {
    const queries = withNewQuery({}, " food ") ?? {};

    assert.deepStrictEqual(Object.keys(queries), ["food"]);
    assert.isNull(withNewQuery(queries, "food"));
    assert.isNull(withNewQuery(queries, "  "));
    assert.isNotNull(withNewQuery(queries, "toString"));
  });

  it("changes and deletes one query, leaving the others", () => {
    const queries = { a: { conditionsOp: "and" }, b: {} } as const;

    assert.deepStrictEqual(withQuery(queries, "a", { conditions: [] }), {
      a: { conditionsOp: "and", conditions: [] },
      b: {},
    });
    assert.deepStrictEqual(withoutQuery(queries, "a"), { b: {} });
  });
});
