import { Effect, Schema } from "effect";
import { Command } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";
import { Toaster } from "@reeve/ui/toasts";
import { orNoop, orToast } from "#api/operation";

const Ids = Schema.Array(Schema.String);

export class DeleteProducts extends Command.Service<DeleteProducts>()("products/DeleteProducts", {
  args: { book: Schema.String, ids: Ids },
  success: orNoop(Schema.Void),
  invalidates: refreshesBook,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* deleteProductsLayer() {
      const client = yield* ReeveClient;
      const toaster = yield* Toaster;
      return ({ book, ids }) =>
        Effect.forEach(ids, (id) => client.operations.delete_product({ params: { book, id } }), {
          discard: true,
        }).pipe(orToast(toaster));
    }),
  );
}
