import { describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Connection } from "#connection/components/Connection";
import type { ConnectionStatus } from "#connection/connection";
import { FillSlot } from "../services/FrameSlots.ts";
import { QueryFailure } from "./QueryFailure.ts";

const alert = HtmlLocator.role("alert");

const inAlerts = FillSlot({ slot: "alerts" });

const shown = Effect.fnUntraced(function* shown(
  status: ConnectionStatus,
  failure: { readonly kept: boolean; readonly reachedServer: boolean },
) {
  const { kept, reachedServer } = failure;

  const scene = yield* HtmlScene.make(QueryFailure, {
    kept,
    failure: { message: "Disk full", reachedServer },
  });

  return scene.shared(Connection, { status });
});

describe("a page's failed query", () => {
  it.effect("says it could not load, or only not refresh when rows are kept", () =>
    Effect.gen(function* says() {
      const empty = yield* shown("live", { kept: false, reachedServer: true });
      const refresh = yield* shown("live", { kept: true, reachedServer: true });

      empty.expectMount(inAlerts).expect(alert).toHaveText("This could not be loadedDisk full");
      refresh
        .expectMount(inAlerts)
        .expect(alert)
        .toHaveText("This could not be refreshedDisk full");
    }),
  );

  it.effect("leaves a lost connection to the connection's own strip", () =>
    Effect.gen(function* quiet() {
      const lost = yield* shown("reconnecting", { kept: true, reachedServer: false });
      const refused = yield* shown("reconnecting", { kept: true, reachedServer: true });
      const empty = yield* shown("offline", { kept: false, reachedServer: false });

      lost.expect(alert).toBeAbsent();
      refused.expectMount(inAlerts).expect(alert).toExist();
      empty.expectMount(inAlerts).expect(alert).toExist();
    }),
  );
});
