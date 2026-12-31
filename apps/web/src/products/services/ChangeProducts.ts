import { Effect, Schema } from "effect";
import { Command } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";
import { Toaster } from "@reeve/ui/toasts";
import { orNoop, orToast } from "#api/operation";

const Ids = Schema.Array(Schema.String);

export class ChangeProducts extends Command.Service<ChangeProducts>()("products/ChangeProducts", {
  args: {
    book: Schema.String,
    ids: Ids,
    change: Schema.Struct({
      archived: Schema.optionalKey(Schema.Boolean),
      itemCategoryId: Schema.optionalKey(Schema.NullOr(Schema.String)),
    }),
  },
  success: orNoop(Schema.Void),
  invalidates: refreshesBook,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* changeProductsLayer() {
      const client = yield* ReeveClient;
      const toaster = yield* Toaster;
      return ({ book, change, ids }) =>
        Effect.forEach(
          ids,
          (id) => client.operations.update_product({ params: { book, id }, payload: change }),
          { discard: true },
        ).pipe(orToast(toaster));
    }),
  );
}
