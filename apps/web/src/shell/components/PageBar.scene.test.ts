import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { AppRoute } from "#routes";
import { DESTINATIONS } from "../nav.ts";
import { startingTrail } from "../trail.ts";
import { PageBar } from "./PageBar.ts";
import { Trail } from "./Trail.ts";

const link = (name: string) => HtmlLocator.role("link", { name });

const trail = startingTrail({ href: "/", path: "/", index: 0, pushed: true });

describe("a phone's bar of pages", () => {
  for (const [route, current] of [
    [AppRoute.Budget(), "Budget"],
    [AppRoute.ReportCashFlow(), "Home"],
    [AppRoute.Reports(), "Home"],
  ] as const) {
    it.effect(`holds the destinations with ${current} alone current at ${route._tag}`, () =>
      Effect.gen(function* holds() {
        const scene = yield* HtmlScene.make(PageBar, { route });
        const bar = scene.shared(Trail, trail);
        assert.notInclude(
          DESTINATIONS.map(({ label }) => label),
          "Reports",
        );
        bar.expect(HtmlLocator.role("link")).toHaveCount(DESTINATIONS.length);
        bar.expect(link("Reports")).toBeAbsent();
        for (const { label } of DESTINATIONS) {
          if (label === current) {
            bar.expect(link(label)).toHaveAttribute("aria-current", "page");
          } else {
            bar.expect(link(label)).toHaveAttribute("aria-current", false);
          }
        }
      }),
    );
  }
});
