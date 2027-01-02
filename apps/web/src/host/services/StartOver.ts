import { Effect } from "effect";
import { Command } from "effect/ui";
import { Host } from "./Host.ts";

export class StartOver extends Command.Service<StartOver>()("host/StartOver", {}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* startOver() {
      const host = yield* Host;
      return () => host.startOver;
    }),
  );
}
