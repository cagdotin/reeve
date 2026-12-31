import { Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { FetchFromBank } from "../services/FetchFromBank.ts";

export const BankSyncMessage = UiSchema.TaggedEnum({
  RequestedSync: { book: Schema.String, accounts: Schema.Array(Schema.String) },
  FinishedSync: {},
});

export const BankSync = Html.component({
  name: "BankSync",
  model: Schema.Struct({ syncing: Schema.Boolean }),
  message: BankSyncMessage,
  shares: {
    value: ({ model }) => model,
    receives: ["RequestedSync"],
  },
  restore: false,
}).make({
  init: () => ({ syncing: false }),
  update: {
    RequestedSync: ($, { accounts, book }) =>
      $.model.syncing
        ? $.model
        : $.evolve({ syncing: true }).run(
            FetchFromBank.make({ book, accounts, force: false }).pipe(
              Command.map(() => BankSyncMessage.FinishedSync()),
            ),
          ),
    FinishedSync: ($) => $.evolve({ syncing: false }),
  },
});
