import { Context, Effect, Layer, Ref } from "effect";
import { PREFERENCE_KEYS } from "../keys.ts";
import type { PreferenceName } from "../keys.ts";
import { StorageBlocked } from "./StorageBlocked.ts";

export interface PreferencesService {
  readonly get: (name: PreferenceName) => Effect.Effect<string | null>;
  readonly set: (name: PreferenceName, value: string | null) => Effect.Effect<void>;
}

const inStorage = <A>(name: PreferenceName, use: (storage: Storage, key: string) => A) => {
  const key = PREFERENCE_KEYS[name];

  return Effect.try({
    try: () => use(globalThis.localStorage, key),
    catch: (cause) => new StorageBlocked({ key, cause }),
  });
};

export class Preferences extends Context.Service<Preferences, PreferencesService>()(
  "@reeve/web-next/preferences/services/Preferences",
) {
  static readonly layerBrowser = Layer.succeed(Preferences, {
    get: Effect.fn("Preferences.get")((name: PreferenceName) =>
      inStorage(name, (storage, key) => storage.getItem(key)).pipe(
        Effect.orElseSucceed(() => null),
      ),
    ),
    set: Effect.fn("Preferences.set")((name: PreferenceName, value: string | null) =>
      inStorage(name, (storage, key) => {
        if (value === null) {
          storage.removeItem(key);
        } else {
          storage.setItem(key, value);
        }
      }).pipe(Effect.ignore),
    ),
  });

  static readonly layerMemory = (saved: Partial<Record<PreferenceName, string>> = {}) =>
    Layer.effect(
      Preferences,
      Effect.gen(function* memoryPreferences() {
        const kept = yield* Ref.make<Partial<Record<PreferenceName, string | null>>>(saved);

        return {
          get: Effect.fnUntraced(function* get(name) {
            const all = yield* Ref.get(kept);

            return all[name] ?? null;
          }),
          set: Effect.fnUntraced(function* set(name, value) {
            yield* Ref.update(kept, (all) => ({ ...all, [name]: value }));
          }),
        };
      }),
    );
}
