import { Effect, Schema } from "effect";
import { Command } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { RequestFailed, requestFailed } from "#api/request-failed";
import { ReeveClient } from "#api/services/ReeveClient";
import { LinkRequestSchema } from "../linking.ts";

export class LinkAccounts extends Command.Service<LinkAccounts>()("banks/LinkAccounts", {
  args: { book: Schema.String, requests: Schema.Array(LinkRequestSchema) },
  error: RequestFailed,
  invalidates: refreshesBook,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* linkLayer() {
      const { operations } = yield* ReeveClient;

      return ({ book, requests }) =>
        Effect.forEach(
          requests,
          Effect.fnUntraced(function* linkAndFetch(payload) {
            const { account } = yield* operations.link_bank_account({ params: { book }, payload });

            yield* operations.sync_bank_accounts({ params: { book }, payload: { account } });
          }),
          { concurrency: "unbounded", discard: true },
        ).pipe(Effect.mapError(requestFailed));
    }),
  );
}
