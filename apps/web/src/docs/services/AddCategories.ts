import { Effect, Schema } from "effect";
import { Command } from "effect/ui";
import { Toaster } from "@reeve/ui/toasts";
import { refreshesBook } from "#api/book-data";
import { orNoop, orToast } from "#api/operation";
import { ReeveClient } from "#api/services/ReeveClient";
import { StarterPickSchema } from "../starter-categories.ts";

export class AddCategories extends Command.Service<AddCategories>()("docs/AddCategories", {
  args: { book: Schema.String, picks: Schema.Array(StarterPickSchema) },
  success: orNoop(Schema.Void),
  invalidates: refreshesBook,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* addCategoriesLayer() {
      const { operations } = yield* ReeveClient;
      const toaster = yield* Toaster;
      return ({ book, picks }) =>
        Effect.forEach(
          picks,
          Effect.fnUntraced(function* addGroup({ group, groupId, names }) {
            const id =
              groupId ??
              (yield* operations.create_category_group({
                params: { book },
                payload: { name: group },
              })).id;
            yield* Effect.forEach(
              names,
              (name) =>
                operations.create_category({ params: { book }, payload: { name, groupId: id } }),
              { discard: true },
            );
          }),
          { discard: true },
        ).pipe(orToast(toaster));
    }),
  );
}
