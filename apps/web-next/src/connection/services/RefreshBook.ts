import { Effect } from "effect";
import { Command } from "effect/ui";
import { refreshesBook } from "#api/book-data";

export class RefreshBook extends Command.Service<RefreshBook>()("connection/RefreshBook", {
  invalidates: refreshesBook,
}) {
  static readonly layer = this.toLayer(() => Effect.void);
}
