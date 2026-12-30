// @effect-diagnostics asyncFunction:off -- Vitest test bodies and fixtures drive Playwright, whose browser API is Promise-only.
import { StorageError } from "@reeve/contract";
import { DateTime, Duration, Effect, Exit, Schema, Scope } from "effect";

export class MissingValue extends Schema.TaggedError<
  MissingValue,
  { readonly brand: unique symbol }
>()("MissingValue", {
  expected: Schema.String,
  got: Schema.Literals(["null", "undefined"]),
}) {
  override get message() {
    return `Expected ${this.expected}, got ${this.got}`;
  }
}

export const present = <T>(value: T | null | undefined, expected = "a value"): T => {
  if (value === null || value === undefined) {
    throw new MissingValue({ expected, got: value === null ? "null" : "undefined" });
  }

  return value;
};

export const inOrder = async <T>(
  items: Iterable<T>,
  step: (item: T, index: number) => Promise<void>,
): Promise<void> => {
  for (const [index, item] of [...items].entries()) {
    // oxlint-disable-next-line no-await-in-loop -- Browser steps act on one shared page, so each must finish before the next starts.
    await step(item, index);
  }
};

export const slowResponse = (latency: Duration.Input = Duration.millis(400)) =>
  Effect.runPromise(Effect.sleep(latency));

export const countUpTo = (count: number) => Array.from({ length: count }, (_, index) => index);

export const monthLabel = (month: string) =>
  DateTime.formatUtc(DateTime.makeUnsafe(`${month}-15T12:00:00Z`), {
    locale: "en-US",
    month: "long",
    year: "numeric",
  });

export const storageFailureBody = (message: string) =>
  JSON.stringify(Schema.encodeSync(StorageError)(new StorageError({ message, cause: null })));

export const acquireScoped = async <A, E>(resource: Effect.Effect<A, E, Scope.Scope>) => {
  const scope = await Effect.runPromise(Scope.make());
  const value = await Effect.runPromise(Scope.provide(scope)(resource));

  return { value, release: () => Effect.runPromise(Scope.close(scope, Exit.void)) };
};
