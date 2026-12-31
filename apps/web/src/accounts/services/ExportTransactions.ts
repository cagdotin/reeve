import { Effect, Schema } from "effect";
import { Command } from "effect/ui";
import { HtmlFiles } from "effect/ui/html";
import { Toaster } from "@reeve/ui/toasts";
import { orToast } from "#api/operation";
import { ReeveClient } from "#api/services/ReeveClient";

export class ExportTransactions extends Command.Service<ExportTransactions>()(
  "accounts/ExportTransactions",
  {
    args: { book: Schema.String, account: Schema.String, name: Schema.String },
  },
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* exportTransactions() {
      const client = yield* ReeveClient;
      const toaster = yield* Toaster;
      return ({ account, book, name }) =>
        client.operations.export_transactions({ params: { book }, query: { account } }).pipe(
          Effect.flatMap((csv) =>
            HtmlFiles.download(new File([csv], `${name}.csv`, { type: "text/csv" })),
          ),
          orToast(toaster),
        );
    }),
  );
}
