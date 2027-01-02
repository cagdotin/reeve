import { today } from "@reeve/contract/rules";
import { Books } from "@reeve/engine";
import { demoOver } from "@reeve/web/demo";
import { Context, Effect, Layer, Option, Ref } from "effect";
import { booksInThePage, forgetUndoSteps } from "./books.ts";
import { fillDemo } from "./data/fill.ts";
import { bookInThePage } from "./node/sqlite.ts";
import { run } from "./run.ts";
import { forgetSaved, readSaved, save } from "./saved-demo.ts";
import { fetchFrom } from "./serve.ts";

const reload = Effect.sync(() => {
  globalThis.location.reload();
});

const startOver = forgetSaved.pipe(
  Effect.ignore,
  Effect.andThen(reload),
  Effect.andThen(Effect.never),
);

const keep = (edited: boolean) =>
  Effect.suspend(() => save({ day: today(), edited, bytes: bookInThePage.bytes() }));

const showApp = Effect.fnUntraced(function* showApp(books: Books["Service"]) {
  yield* Layer.build(demoOver({ fetch: fetchFrom(books), startOver }));
  document.querySelector("#opening")?.remove();
  return yield* Effect.never;
});

const showFailure = Effect.sync(() => {
  document.querySelector("#opening")?.toggleAttribute("data-failed", true);
});

const openFresh = Effect.fnUntraced(function* openFresh(onChange: Effect.Effect<void>) {
  const books = Context.get(yield* Layer.build(booksInThePage(onChange)), Books);
  yield* fillDemo(run, today()).pipe(
    Effect.andThen(forgetUndoSteps),
    Effect.provideService(Books, books),
  );
  yield* keep(false);
  return books;
});

const openKept = (bytes: Uint8Array, onChange: Effect.Effect<void>) =>
  Effect.sync(() => {
    bookInThePage.read(bytes);
  }).pipe(
    Effect.andThen(Layer.build(booksInThePage(onChange))),
    Effect.map(Context.get(Books)),
    Effect.tapCause((cause) => Effect.logWarning("The kept demo did not open again", cause)),
    Effect.catchCause(() => forgetSaved.pipe(Effect.andThen(reload), Effect.andThen(Effect.never))),
  );

export const openDemo = Effect.gen(function* openDemo() {
  const ready = yield* Ref.make(false);
  const onChange = Effect.flatMap(Ref.get(ready), (isReady) =>
    isReady ? keep(true) : Effect.void,
  );
  const saved = yield* readSaved(today());
  const books = yield* Option.match(saved, {
    onNone: () => openFresh(onChange),
    onSome: ({ bytes }) => openKept(bytes, onChange),
  });
  yield* Ref.set(ready, true);
  return yield* showApp(books);
}).pipe(
  Effect.scoped,
  Effect.tapCause((cause) => Effect.logError("The demo did not open", cause)),
  Effect.catchCause(() => showFailure),
);
