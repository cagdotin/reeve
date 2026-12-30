import { Command } from "effect/ui";

export const showsFresh = Command.afterRefetch("5 seconds");
