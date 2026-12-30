import { Effect, Schema } from "effect";
import { Command } from "effect/ui";
import { Toaster } from "@reeve/ui-next/toasts";
import { refreshesBook } from "#api/book-data";
import { describeFailure } from "#api/failure";
import { ReeveClient } from "#api/services/ReeveClient";
import { retryToast, syncSummary } from "../bank.ts";

const UNANSWERED = "The bank did not answer";

export class FetchFromBank extends Command.Service<FetchFromBank>()("accounts/FetchFromBank", {
  args: { book: Schema.String, account: Schema.String, force: Schema.Boolean },
  invalidates: refreshesBook,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* fetchFromBank() {
      const client = yield* ReeveClient;
      const toaster = yield* Toaster;

      return ({ account, book, force }) => {
        const id = `bank:${account}`;

        return toaster.close(retryToast(account)).pipe(
          Effect.andThen(
            client.operations.sync_bank_accounts({
              params: { book },
              payload: { account, force },
            }),
          ),
          Effect.matchEffect({
            onFailure: (problem) =>
              toaster.add({ id, type: "error", title: describeFailure(problem).message }),
            onSuccess: ([result]) => {
              if (result === undefined) {
                return Effect.void;
              }

              if (result.status === "ok") {
                return toaster.add({
                  id,
                  type: "success",
                  title: `Fetched: ${syncSummary(result)}`,
                });
              }

              return toaster.add({
                id: result.status === "rate_limited" && !force ? retryToast(account) : id,
                type: "error",
                title: result.message ?? UNANSWERED,
              });
            },
          }),
        );
      };
    }),
  );
}
