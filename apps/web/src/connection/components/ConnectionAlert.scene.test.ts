import { describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { FillSlot } from "#shell/services/FrameSlots";
import { ConnectionAlert } from "./ConnectionAlert.ts";
import { Connection, ConnectionMessage } from "./Connection.ts";

const strip = HtmlLocator.role("status");

describe("the strip of a lost connection", () => {
  it.effect("says it is reconnecting while the feed is lost, and can be asked to retry", () =>
    Effect.gen(function* reconnects() {
      const scene = yield* HtmlScene.make(ConnectionAlert, {});
      scene
        .shared(Connection, { status: "reconnecting" })
        .expectMount(FillSlot({ slot: "alerts" }))
        .expect(strip)
        .toHaveText(/^Reconnecting…/u)
        .click(HtmlLocator.role("button", { name: "Retry" }))
        .sent(Connection, ConnectionMessage.RequestedRetry());
    }),
  );
});
