import { Effect, Schema } from "effect";
import { Command } from "effect/ui";
import { DismissedTag } from "../queries/DismissedKeys.ts";
import { Dismissed } from "./Dismissed.ts";

export class SaveDismissed extends Command.Service<SaveDismissed>()("schedules/SaveDismissed", {
  args: { book: Schema.String, keys: Schema.Array(Schema.String) },
  invalidates: () => [DismissedTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* saveDismissed() {
      const { write } = yield* Dismissed;

      return ({ book, keys }) => write(book, keys);
    }),
  );
}
