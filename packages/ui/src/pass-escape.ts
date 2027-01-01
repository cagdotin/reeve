import { Effect } from "effect";
import { Command, Component } from "effect/ui";
import { focusedElement } from "./tree.ts";

export const PassEscapeOn = Command.make("PassEscapeOn", {}, () =>
  Effect.sync(() => {
    focusedElement()
      ?.closest("[data-escape-from]")
      ?.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
      );
    return Component.noop;
  }),
);
