import { describe, expect, it } from "vitest";
import { pageRoute, reeveRoute, SETTINGS_ROUTE } from "./route.ts";

describe("reeve's place in Pi's address", () => {
  it.each([
    "/",
    "/accounts/all",
    "/accounts/a%2Fb?month=2027-01&check=stale",
    "/reports/custom?explore=%7B%22a%22%3A1%7D",
    "/?dashboard=d1",
    "/docs/budget/holding#next-month",
  ])("comes back as %s", (href) => {
    const segments = reeveRoute.format(pageRoute(href));
    expect(segments).not.toContain("");
    expect(reeveRoute.parse(segments)?.value).toStrictEqual(pageRoute(href));
  });

  it("keeps Pi's settings of the budget apart", () => {
    expect(reeveRoute.parse(reeveRoute.format(SETTINGS_ROUTE))?.value).toStrictEqual(
      SETTINGS_ROUTE,
    );
  });
});
