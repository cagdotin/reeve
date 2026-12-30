import { Effect, Schema } from "effect";
import { Command } from "effect/ui";
import { requestFailed, RequestFailed } from "#api/request-failed";

export const BankFileSchema = Schema.Struct({ name: Schema.String, content: Schema.String });

export class ReadBankFile extends Command.Service<ReadBankFile>()("register/ReadBankFile", {
  args: { file: Schema.instanceOf(File) },
  success: BankFileSchema,
  error: RequestFailed,
  mode: "switch",
}) {
  static readonly layer = this.toLayer(({ file }) =>
    Effect.tryPromise({
      try: () => file.text(),
      catch: () => requestFailed({ message: `${file.name} could not be read` }),
    }).pipe(Effect.map((content) => ({ name: file.name, content }))),
  );
}
