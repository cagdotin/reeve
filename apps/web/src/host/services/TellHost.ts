import { Effect, Stream } from "effect";
import { Mount } from "effect/ui";
import { PageViewSchema, ShellViewSchema } from "../view.ts";
import { Host } from "./Host.ts";

export const TellPage = Mount.makeStream(
  "TellPage",
  { args: PageViewSchema.fields },
  (_main: HTMLElement, first, changes) =>
    Stream.unwrap(
      Effect.gen(function* tellPage() {
        const host = yield* Host;
        return Stream.concat(Stream.make(first), changes).pipe(
          Stream.tap(host.tellPage),
          Stream.drain,
        );
      }),
    ),
);

export const TellShell = Mount.makeStream(
  "TellShell",
  { args: ShellViewSchema.fields },
  (_marker: HTMLElement, first, changes) =>
    Stream.unwrap(
      Effect.gen(function* tellShell() {
        const host = yield* Host;
        return Stream.concat(Stream.make(first), changes).pipe(
          Stream.tap(host.tellShell),
          Stream.drain,
        );
      }),
    ),
);
