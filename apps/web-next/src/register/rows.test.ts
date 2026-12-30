import { assert, describe, it } from "@effect/vitest";
import { registerRow } from "#testing/fixtures";
import { byDay, byMonth } from "./lines.ts";
import { selectionInput, selectRows, toggleRows } from "./selection.ts";

const on = (id: string, date: string) => registerRow(id, { date });

const named = (groups: ReturnType<typeof byDay>) =>
  groups.map(({ name, rows: members }) => [
    name,
    members.map(({ transactionId }) => transactionId),
  ]);

describe("the register's dividers", () => {
  const rows = [on("a", "2026-11-01"), on("b", "2026-10-30"), on("c", "2026-10-30")];

  it("stand before each month and day, newest first", () => {
    assert.deepStrictEqual(named(byMonth(rows)), [
      ["2026-11", ["a"]],
      ["2026-10", ["b", "c"]],
    ]);
    assert.deepStrictEqual(named(byDay(rows)), [
      ["2026-11-01", ["a"]],
      ["2026-10-30", ["b", "c"]],
    ]);
    assert.deepStrictEqual(byMonth([]), []);
  });
});

describe("the selection", () => {
  const [t, u] = [
    registerRow("t", { accountId: "a" }),
    registerRow("u", { accountId: "b" }),
  ] as const;

  it("remembers each row's account, so a row no longer shown is still written", () => {
    const picked = toggleRows(toggleRows([], [t]), [u]);

    assert.deepStrictEqual(selectionInput(picked), {
      ids: ["t", "u"],
      accountOf: [
        { id: "t", account: "a" },
        { id: "u", account: "b" },
      ],
    });
    assert.deepStrictEqual(selectionInput(toggleRows(picked, [t])).ids, ["u"]);
  });

  it("completes a month before it clears it", () => {
    const all = toggleRows(selectRows([u]), [t, u]);

    assert.deepStrictEqual(selectionInput(all).ids, ["u", "t"]);
    assert.deepStrictEqual(toggleRows(all, [t, u]), []);
  });

  it("counts a transfer's two rows once, from the first account", () => {
    const other = registerRow("t", { accountId: "b" });

    assert.deepStrictEqual(selectRows([t, other]), [{ id: "t", account: "a" }]);
  });
});
