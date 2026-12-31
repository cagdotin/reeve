import { Effect } from "effect";
import { Command, Component } from "effect/ui";

export const PassEscapeOn = Command.make("PassEscapeOn", {}, () =>
  Effect.sync(() => {
    document.activeElement
      ?.closest("[data-escape-from]")
      ?.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
      );

    return Component.noop;
  }),
);
