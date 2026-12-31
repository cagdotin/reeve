import { Effect, Schema } from "effect";
import { Command } from "effect/ui";
import { PreferenceNameSchema } from "../keys.ts";
import { Preferences } from "./Preferences.ts";

export class SavePreference extends Command.Service<SavePreference>()(
  "preferences/SavePreference",
  { args: { name: PreferenceNameSchema, value: Schema.NullOr(Schema.String) } },
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* savePreference() {
      const { set } = yield* Preferences;

      return ({ name, value }) => set(name, value);
    }),
  );
}
