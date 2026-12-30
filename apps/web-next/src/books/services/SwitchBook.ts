import { Effect, Schema } from "effect";
import { Command } from "effect/ui";
import { Preferences } from "#preferences/services/Preferences";

export class SwitchBook extends Command.Service<SwitchBook>()("books/SwitchBook", {
  args: { book: Schema.String, to: Schema.optional(Schema.String) },
}) {
  static readonly layerBrowser = this.toLayer(
    Effect.gen(function* switchBook() {
      const { set } = yield* Preferences;

      return ({ book, to = "/" }) =>
        set("book", book).pipe(
          Effect.andThen(
            Effect.sync(() => {
              globalThis.location.assign(to);
            }),
          ),
        );
    }),
  );
}
