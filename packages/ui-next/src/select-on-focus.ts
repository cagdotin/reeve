import { Effect, Stream } from "effect";
import { Mount } from "effect/ui";

export const SelectOnFocus = Mount.makeStream("SelectOnFocus", {}, (field: HTMLInputElement) =>
  Stream.fromEventListener<FocusEvent>(field, "focus").pipe(
    Stream.tap(() =>
      Effect.sync(() => {
        field.select();
      }),
    ),
    Stream.drain,
  ),
);
