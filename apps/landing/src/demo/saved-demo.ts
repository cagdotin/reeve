import { monthOf } from "@reeve/contract/rules";
import { Effect, Option, Schema } from "effect";

const DATABASE = "reeve-demo";

const STORE = "book";

const KEY = "latest";

const SavedDemo = Schema.Struct({
  day: Schema.String,
  edited: Schema.Boolean,
  bytes: Schema.Uint8Array,
});

type Saved = typeof SavedDemo.Type;

class NotKept extends Schema.TaggedError<NotKept, { readonly brand: unique symbol }>()("NotKept", {
  cause: Schema.Defect(),
}) {}

const decodeSaved = Schema.decodeUnknownOption(SavedDemo);

const answerOf = <A>(ask: () => IDBRequest<A>) =>
  Effect.callback<A, NotKept>((resume) => {
    const request = ask();
    request.addEventListener("success", () => {
      resume(Effect.succeed(request.result));
    });
    request.addEventListener("error", () => {
      resume(Effect.fail(new NotKept({ cause: request.error })));
    });
  }).pipe(Effect.catchDefect((cause) => Effect.fail(new NotKept({ cause }))));

const openStore = Effect.acquireRelease(
  answerOf(() => {
    const request = indexedDB.open(DATABASE, 1);
    request.addEventListener("upgradeneeded", () => {
      request.result.createObjectStore(STORE);
    });
    return request;
  }),
  (database) =>
    Effect.sync(() => {
      database.close();
    }),
);

const inStore = <A>(mode: IDBTransactionMode, use: (store: IDBObjectStore) => IDBRequest<A>) =>
  openStore.pipe(
    Effect.flatMap((database) =>
      answerOf(() => use(database.transaction(STORE, mode).objectStore(STORE))),
    ),
    Effect.scoped,
  );

const isStillGood = ({ day, edited }: Saved, today: string) =>
  edited ? monthOf(day) === monthOf(today) : day === today;

export const readSaved = (today: string) =>
  inStore("readonly", (store) => store.get(KEY)).pipe(
    Effect.map((found) => Option.filter(decodeSaved(found), (saved) => isStillGood(saved, today))),
    Effect.orElseSucceed(() => Option.none<Saved>()),
  );

export const save = (demo: Saved) =>
  inStore("readwrite", (store) => store.put(demo, KEY)).pipe(Effect.ignore);

export const forgetSaved = inStore("readwrite", (store) => store.delete(KEY));
