import { assert, describe, it } from "@effect/vitest";
import { Option } from "effect";
import { AppRoute } from "#routes";
import { account } from "#testing/fixtures";
import {
  emptyWords,
  filterFrom,
  filterGroups,
  isFiltered,
  registerInput,
  searchFrom,
  summedAccounts,
} from "./search.ts";
import type { RegisterFilter, RegisterQuestion } from "./search.ts";

const TODAY = "2026-11-02";

const everything: RegisterFilter = { filters: {}, month: undefined, check: undefined };

const asked = (param: string, change: Partial<RegisterQuestion> = {}) =>
  registerInput({ ...everything, param, query: "", today: TODAY, ...change });

const printed = (filter: Partial<RegisterFilter>) =>
  decodeURIComponent(
    AppRoute.Register.href({
      params: { account: "a" },
      search: searchFrom({ ...everything, ...filter }),
    }),
  );

describe("the register's address", () => {
  it("writes back only what is set", () => {
    assert.strictEqual(
      printed({ filters: { payees: ["p"], status: [] } }),
      '/accounts/a?payees=["p"]',
    );
    assert.strictEqual(
      printed({ month: "2026-10", check: "uncategorized" }),
      "/accounts/a?month=2026-10&check=uncategorized",
    );
    assert.strictEqual(printed({}), "/accounts/a");
  });

  it("drops a filter that does not read", () => {
    const route = Option.getOrThrow(
      AppRoute.parse("/accounts/a?payees=[]&month=October&check=nope"),
    );

    assert.isTrue(AppRoute.isAnyOf(["Register"])(route));

    if (AppRoute.isAnyOf(["Register"])(route)) {
      assert.deepStrictEqual(filterFrom(route.search), everything);
    }
  });
});

describe("what the register asks for", () => {
  it("lists an account or a group of them, narrowed", () => {
    assert.deepStrictEqual(asked("a"), { account: "a" });
    assert.deepStrictEqual(asked("budgeted", { query: " x " }), { onBudget: true, query: "x" });
    assert.deepStrictEqual(asked("uncategorized"), { uncategorized: true });
    assert.deepStrictEqual(
      asked("all", { filters: { status: ["cleared", "bad"] }, month: "2026-02" }),
      { from: "2026-02-01", to: "2026-02-28", status: ["cleared"] },
    );
  });

  it("narrows to a check, keeping the earlier of a month's end and the check's day", () => {
    assert.deepStrictEqual(asked("a", { check: "uncategorized" }), {
      account: "a",
      uncategorized: true,
    });
    assert.deepStrictEqual(asked("a", { check: "stale" }), {
      account: "a",
      status: ["uncleared"],
      to: "2026-10-02",
    });
    assert.strictEqual(asked("a", { check: "stale", month: "2026-11" }).to, "2026-10-02");
    assert.strictEqual(asked("a", { check: "stale", month: "2026-02" }).to, "2026-02-28");
  });

  it("asks the same question again, whatever was asked before", () => {
    asked("all", { query: "x", check: "stale" });
    assert.deepStrictEqual(asked("all"), {});
  });

  it("counts a check as a filter, and says why nothing is listed", () => {
    assert.isFalse(isFiltered(" ", everything));
    assert.isTrue(isFiltered("", { ...everything, check: "stale" }));
    assert.isTrue(isFiltered("", { ...everything, filters: { payees: ["p"] } }));
    assert.strictEqual(emptyWords("uncategorized", false), "Nothing to categorize.");
    assert.strictEqual(emptyWords("uncategorized", true), "No transaction matches.");
  });
});

describe("the accounts behind the balances", () => {
  const accounts = [
    account("b"),
    account("o", { onBudget: false }),
    account("c", { closed: true }),
  ];

  const summed = (param: string) => summedAccounts(param, accounts).map(({ id }) => id);

  it("are a group's open ones, or the one shown even when closed", () => {
    assert.deepStrictEqual(summed("all"), ["b", "o"]);
    assert.deepStrictEqual(summed("budgeted"), ["b"]);
    assert.deepStrictEqual(summed("offbudget"), ["o"]);
    assert.deepStrictEqual(summed("c"), ["c"]);
    assert.deepStrictEqual(summed("gone"), []);
  });

  it("are a filter only where several are listed", () => {
    const ids = (listed: typeof accounts | null) => filterGroups(listed, []).map(({ id }) => id);

    assert.deepStrictEqual(ids(null), ["categories", "status"]);
    assert.deepStrictEqual(ids(accounts), ["accounts", "categories", "status"]);
  });
});
