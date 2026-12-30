import { Context, Effect, Layer, Option, Schema } from "effect";
import { bookPreferenceKey } from "#preferences/keys";
import { StorageBlocked } from "#preferences/services/StorageBlocked";

const decodeKeys = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.Array(Schema.String)));

const inStorage = <A>(book: string, use: (storage: Storage, key: string) => A) => {
  const key = bookPreferenceKey("dismissedSchedules", book);

  return Effect.try({
    try: () => use(globalThis.localStorage, key),
    catch: (cause) => new StorageBlocked({ key, cause }),
  });
};

export interface DismissedService {
  readonly read: (book: string) => Effect.Effect<readonly string[]>;
  readonly write: (book: string, keys: readonly string[]) => Effect.Effect<void>;
}

export class Dismissed extends Context.Service<Dismissed, DismissedService>()(
  "@reeve/web-next/schedules/services/Dismissed",
) {
  static readonly layerBrowser = Layer.succeed(Dismissed, {
    read: Effect.fn("Dismissed.read")((book: string) =>
      inStorage(book, (storage, key) => storage.getItem(key)).pipe(
        Effect.orElseSucceed(() => null),
        Effect.map((saved) => Option.getOrElse(decodeKeys(saved), () => [])),
      ),
    ),
    write: Effect.fn("Dismissed.write")((book: string, keys: readonly string[]) =>
      inStorage(book, (storage, key) => {
        storage.setItem(key, JSON.stringify(keys));
      }).pipe(Effect.ignore),
    ),
  });
}
