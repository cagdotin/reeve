import { Books, runOperation } from "@reeve/engine";
import { Effect } from "effect";
import type { Backend } from "./backend.ts";
import { isClientError } from "./backend.ts";

export const embeddedBackend = (books: Books["Service"]): Backend => ({
  run: (name, _operation, input) =>
    runOperation(name, input).pipe(
      Effect.provideService(Books, books),
      Effect.catchIf(isClientError, Effect.fail, Effect.die),
    ),
});
