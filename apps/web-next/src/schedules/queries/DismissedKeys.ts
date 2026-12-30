import { Effect, Schema } from "effect";
import { Query } from "effect/ui";
import { Dismissed } from "../services/Dismissed.ts";

export const DismissedTag = Query.Tag("dismissed-schedules");

export class DismissedKeys extends Query.Service<DismissedKeys>()("schedules/DismissedKeys", {
  args: { book: Schema.String },
  success: Schema.Array(Schema.String),
  staleTime: "Infinity",
  tags: [DismissedTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* dismissedKeys() {
      const { read } = yield* Dismissed;

      return ({ book }) => read(book);
    }),
  );
}
