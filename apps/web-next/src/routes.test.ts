import { assert, describe, it } from "@effect/vitest";
import { Option } from "effect";
import { AppRoute } from "./routes.ts";

const reprinted = (address: string) =>
  Option.map(AppRoute.parse(address), (route) => decodeURIComponent(AppRoute.print(route)));

describe("addresses", () => {
  for (const address of [
    "/",
    "/?dashboard=d1",
    "/budget?month=2026-02",
    "/accounts/all",
    '/accounts/a1?categories=["c1","c2"]&month=2026-02&check=stale',
    "/payees?account=budgeted",
    '/rules?payee=["p1"]&account=a1',
    "/schedules",
    "/reports",
    '/reports/net-worth?report=r1&scope={"mode":"selected","ids":["a1"]}',
    '/reports/custom?id=r1&explore={"mode":"total"}',
    "/receipts",
    "/receipts/r1",
    "/products?tab=unassigned",
    "/products/p1",
    "/reports/items",
    "/settings/banks",
    "/docs",
    "/docs/rules/shell",
  ]) {
    it(`${address} reads and prints as the React app's`, () => {
      assert.deepStrictEqual(reprinted(address), Option.some(address));
    });
  }

  it("quotes a text that would read as JSON, as the React app does", () => {
    assert.strictEqual(
      AppRoute.Payees.href({ search: { account: "42" } }),
      "/payees?account=%2242%22",
    );
    assert.deepStrictEqual(
      reprinted("/payees?account=%2242%22"),
      Option.some('/payees?account="42"'),
    );
  });

  for (const [old, now] of [
    ["/accounts", "/accounts/all"],
    ["/reports/library", "/reports"],
    ["/settings", "/settings/general"],
    ["/settings/nowhere", "/settings/general"],
  ] as const) {
    it(`${old} lands on ${now}`, () => {
      assert.deepStrictEqual(reprinted(old), Option.some(now));
    });
  }

  it("drops a search param that does not fit", () => {
    assert.deepStrictEqual(reprinted("/budget?month=soon"), Option.some("/budget"));
  });

  it("answers any other address with no page", () => {
    assert.deepStrictEqual(
      Option.map(AppRoute.parse("/no-such-page"), (route) => route._tag),
      Option.some("NotFound"),
    );
  });
});
