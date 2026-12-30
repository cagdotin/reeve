import { Effect, Schema } from "effect";
import { Command } from "effect/ui";
import { HtmlFiles } from "effect/ui/html";
import { requestFailed, RequestFailed } from "#api/request-failed";
import { ReeveClient } from "#api/services/ReeveClient";

export class ExportTransactions extends Command.Service<ExportTransactions>()(
  "accounts/ExportTransactions",
  {
    args: { book: Schema.String, account: Schema.String, name: Schema.String },
    error: RequestFailed,
  },
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* exportTransactions() {
      const client = yield* ReeveClient;

      return ({ account, book, name }) =>
        client.operations.export_transactions({ params: { book }, query: { account } }).pipe(
          Effect.mapError(requestFailed),
          Effect.flatMap((csv) =>
            HtmlFiles.download(new File([csv], `${name}.csv`, { type: "text/csv" })),
          ),
        );
    }),
  );
}
