import { assert, describe, it } from "@effect/vitest";
import { AppRoute } from "#routes";
import { rescoped, scopeAt, scopeInput, scopePhrase } from "./scope.ts";

const register = (account: string) => AppRoute.Register({ params: { account } });

describe("the account scope", () => {
  it("is read from the register's address, or else from ?account=", () => {
    assert.strictEqual(scopeAt(register("abc")), "abc");
    assert.strictEqual(scopeAt(AppRoute.Schedules({ search: { account: "abc" } })), "abc");
    assert.strictEqual(scopeAt(AppRoute.Rules()), "all");
  });

  it("reads the uncategorized queue as the budget accounts it draws on", () => {
    assert.strictEqual(scopeAt(register("uncategorized")), "budgeted");
  });

  it("becomes an operation's input and a phrase", () => {
    assert.deepStrictEqual(scopeInput("all"), {});
    assert.deepStrictEqual(scopeInput("budgeted"), { onBudget: true });
    assert.deepStrictEqual(scopeInput("abc"), { account: "abc" });
    assert.strictEqual(scopePhrase("offbudget", "Checking"), "off-budget accounts");
    assert.strictEqual(scopePhrase("abc", "Checking"), "Checking");
  });

  it("changes on the page it is on, keeping the other filters", () => {
    assert.strictEqual(
      AppRoute.print(
        rescoped(AppRoute.Rules({ search: { payee: ["p1"], account: "a1" } }), "budgeted"),
      ),
      AppRoute.Rules.href({ search: { payee: ["p1"], account: "budgeted" } }),
    );
    assert.strictEqual(
      AppRoute.print(
        rescoped(
          AppRoute.Register({
            params: { account: "all" },
            search: { month: "2026-02", accounts: ["a1"] },
          }),
          "a2",
        ),
      ),
      "/accounts/a2?month=2026-02",
    );
  });
});
