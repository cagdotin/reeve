import { Effect, Schema } from "effect";
import { Command } from "effect/ui";
import { Host } from "./Host.ts";

export class AskHost extends Command.Service<AskHost>()("host/AskHost", {
  args: { text: Schema.NullOr(Schema.String) },
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* askHost() {
      const { ask } = yield* Host;
      return ({ text }) => ask(text);
    }),
  );
}
