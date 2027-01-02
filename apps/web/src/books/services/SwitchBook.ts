import { Effect, Schema, Stream } from "effect";
import { Command, Router } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { Preferences } from "#preferences/services/Preferences";
import { inApp } from "#routes";

export class SwitchBook extends Command.Service<SwitchBook>()("books/SwitchBook", {
  args: { book: Schema.String, to: Schema.optional(Schema.String) },
  invalidates: refreshesBook,
}) {
  static readonly layerBrowser = this.toLayer(
    Effect.gen(function* switchBook() {
      const { set } = yield* Preferences;
      return ({ book, to = inApp("/") }) =>
        set("book", book).pipe(
          Effect.andThen(
            Effect.sync(() => {
              globalThis.location.assign(to);
            }),
          ),
          Effect.andThen(Effect.never),
        );
    }),
  );

  static readonly layerInPlace = this.toLayer(
    Effect.gen(function* switchBookInPlace() {
      const { set } = yield* Preferences;
      const router = yield* Router.Router;
      const nextAddress = router.changes.pipe(
        Stream.drop(1),
        Stream.runHead,
        Effect.as(router),
        Effect.map(({ location }) => location().url),
      );
      const landsOn = (to: string) =>
        Effect.suspend(() => {
          const answered = router.blocked() ? nextAddress : Effect.succeed(to);
          return Effect.all([answered, router.navigate(to)], { concurrency: "unbounded" }).pipe(
            Effect.map(([url]) => url === to),
          );
        });
      return ({ book, to = inApp("/") }) =>
        landsOn(to).pipe(Effect.flatMap((arrived) => (arrived ? set("book", book) : Effect.void)));
    }),
  );
}
