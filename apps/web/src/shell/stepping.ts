import { Command, Router } from "effect/ui";
import type { Step } from "#desktop/step";
import { canGoBack, canGoForward } from "./trail.ts";
import type { Trail } from "./trail.ts";

export const stepping = (trail: Trail, step: Step) => {
  if (step === "back") {
    return canGoBack(trail) ? [Router.Back.make().pipe(Command.asNoop)] : [];
  }
  return canGoForward(trail) ? [Router.Forward.make().pipe(Command.asNoop)] : [];
};
