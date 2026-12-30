import { Effect, Schema } from "effect";
import { Command } from "effect/ui";

import { COPY_BLOCKED, CopyBlocked } from "./CopyBlocked.ts";

export class CopyText extends Command.Service<CopyText>()("components/CopyText", {
  args: { text: Schema.String },
  error: CopyBlocked,
}) {
  static readonly layerBrowser = this.toLayer(({ text }) =>
    Effect.tryPromise({
      try: () => globalThis.navigator.clipboard.writeText(text),
      catch: (cause) => new CopyBlocked({ message: COPY_BLOCKED, cause }),
    }),
  );
}

export const WaitWhileCopied = Command.make("WaitWhileCopied", { mode: "switch" }, () =>
  Effect.sleep("1500 millis"),
);
