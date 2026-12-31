import { Effect, pipe, Schema } from "effect";
import { Command } from "effect/ui";
import { Toaster } from "@reeve/ui/toasts";
import { refreshesBook } from "#api/book-data";
import { describeFailure } from "#api/failure";
import { ReeveClient } from "#api/services/ReeveClient";
import { retryToast, syncReport } from "../bank.ts";

export class FetchFromBank extends Command.Service<FetchFromBank>()("accounts/FetchFromBank", {
  args: {
    book: Schema.String,
    accounts: Schema.Array(Schema.String),
    force: Schema.Boolean,
  },
  invalidates: refreshesBook,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* fetchFromBank() {
      const { operations } = yield* ReeveClient;
      const toaster = yield* Toaster;
      return ({ accounts, book, force }) => {
        const id = `bank:${accounts.join(",")}`;
        return Effect.gen(function* fetching() {
          yield* toaster.close(retryToast(accounts));
          const answers = yield* pipe(
            accounts,
            Effect.forEach((account) =>
              operations.sync_bank_accounts({ params: { book }, payload: { account, force } }),
            ),
          );
          const results = answers.flat();
          const links = yield* operations.bank_status({ params: { book } }).pipe(
            Effect.map((status) => status.links),
            Effect.orElseSucceed(() => []),
          );
          const names = new Map(links.map(({ account, accountName }) => [account, accountName]));
          const report = syncReport(results, names);
          const limited = results.filter(({ status }) => status === "rate_limited");
          if (report !== null) {
            yield* toaster.add({
              ...report,
              id:
                limited.length > 0 && !force
                  ? retryToast(limited.map(({ account }) => account))
                  : id,
            });
          }
        }).pipe(
          Effect.matchEffect({
            onFailure: (problem) =>
              toaster.add({ id, type: "error", title: describeFailure(problem).message }),
            onSuccess: () => Effect.void,
          }),
          Effect.asVoid,
        );
      };
    }),
  );
}
