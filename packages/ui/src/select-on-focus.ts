import { Effect, Stream } from "effect";
import { Mount } from "effect/ui";
import { isStillIn } from "./leaving.ts";

export const SelectOnFocus = Mount.makeStream("SelectOnFocus", {}, (field: HTMLInputElement) => {
  let returning = false;
  const left = Stream.fromEventListener<FocusEvent>(field, "blur").pipe(
    Stream.tap(() =>
      Effect.sync(() => {
        returning = isStillIn(field);
      }),
    ),
  );
  const focused = Stream.fromEventListener<FocusEvent>(field, "focus").pipe(
    Stream.tap(() =>
      Effect.sync(() => {
        if (!returning) {
          field.select();
        }
      }),
    ),
  );
  return Stream.merge(left, focused).pipe(Stream.drain);
});
