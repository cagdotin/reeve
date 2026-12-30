import { NodeFileSystem, NodePath } from "@effect/platform-node";
import * as fc from "fast-check";
import { DateTime, Effect, FileSystem, Layer, Path, Schema } from "effect";
import type { Context, Scope } from "effect";
import { DatabaseSync } from "node:sqlite";
import type { BudgetMonth } from "@reeve/contract";
import type { OperationName } from "@reeve/contract/catalog";
import type { Input, Output } from "@reeve/contract/operations";
import { assert } from "vitest";
import { Books } from "../src/books.ts";
import { runOperation } from "../src/operations.ts";

export const writeOlderRule = (file: string, rule: string, actions: readonly unknown[]) => {
  const client = new DatabaseSync(file);
  client.prepare("UPDATE rules SET actions = ? WHERE id = ?").run(JSON.stringify(actions), rule);
  client.close();
};

export const present = <A>(value: A): NonNullable<A> => {
  assert.exists(value);

  return value;
};

export const envelopeOf = (month: BudgetMonth | undefined) => {
  const { summary } = present(month);
  assert(summary.type === "envelope", "an envelope budget");

  return summary;
};

export const trackingOf = (month: BudgetMonth | undefined) => {
  const { summary } = present(month);
  assert(summary.type === "tracking", "a tracking budget");

  return summary;
};

const OperationFailure = Schema.Struct({ _tag: Schema.String, message: Schema.String });

export type OperationFailure = typeof OperationFailure.Type;

const isOperationFailure = Schema.is(OperationFailure);

export type { Input, Output };

export type BookInput<K extends OperationName> = Omit<Input<K>, "book">;

export type RuleCondition = NonNullable<BookInput<"create_rule">["conditions"]>[number];

export type RuleAction = NonNullable<BookInput<"create_rule">["actions"]>[number];

export type Overrides<K extends OperationName, Filled extends keyof BookInput<K>> = Omit<
  BookInput<K>,
  Filled
> &
  Partial<Pick<BookInput<K>, Filled>>;

export type SetAction = Extract<RuleAction, { readonly op: "set" }>;

export type Call = <K extends OperationName>(
  name: K,
  input?: Input<K>,
) => Effect.Effect<Output<K>, OperationFailure>;

export const inBook =
  (home: () => { readonly call: Call }, book: () => string) =>
  <K extends OperationName>(
    name: K,
    input?: BookInput<K>,
  ): Effect.Effect<Output<K>, OperationFailure> =>
    // SAFETY: Input<K> is BookInput<K> plus its optional book.
    home().call(name, { book: book(), ...input });

export interface Scratch {
  readonly home: string;
  readonly files: FileSystem.FileSystem;
  readonly path: Path.Path;
  readonly books: Context.Context<Books>;
  readonly call: Call;
  readonly run: (
    name: string,
    input?: Record<string, unknown>,
  ) => Effect.Effect<unknown, OperationFailure>;
  readonly fails: (
    name: string,
    input?: Record<string, unknown>,
  ) => Effect.Effect<OperationFailure>;
}

export const platform = Layer.mergeAll(NodeFileSystem.layer, NodePath.layer);

export const sha256 = (bytes: Uint8Array<ArrayBuffer>) =>
  Effect.promise(() => crypto.subtle.digest("SHA-256", bytes)).pipe(
    Effect.map((digest) => Buffer.from(digest).toString("hex")),
  );

export const reopen = (home: string): Effect.Effect<Scratch, never, Scope.Scope> =>
  Effect.gen(function* reopen() {
    const files = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const books = yield* Layer.build(Books.layer({ home }));

    const run = (name: string, input: Record<string, unknown> = {}) =>
      // @effect-diagnostics-next-line anyUnknownInErrorContext:off -- runOperation (src/operations.ts) dispatches by name and types its failures unknown; the catch below narrows them to OperationFailure.
      runOperation(name, input).pipe(
        Effect.provide(books),
        Effect.catch((error) =>
          isOperationFailure(error) ? Effect.fail(error) : Effect.die(error),
        ),
      );

    const call = <K extends OperationName>(name: K, input?: Input<K>) =>
      // SAFETY: runOperation decodes the input with K's schema and answers with K's success schema.
      run(name, input ?? {}) as Effect.Effect<Output<K>, OperationFailure>;

    const fails = (name: string, input: Record<string, unknown> = {}) =>
      run(name, input).pipe(
        Effect.flatMap((value) =>
          Effect.die(new Error(`${name} succeeded with ${JSON.stringify(value)}`)),
        ),
        Effect.flip,
      );

    return { home, files, path, books, call, run, fails };
  }).pipe(Effect.provide(platform));

export const scratch: Effect.Effect<Scratch, never, Scope.Scope> = Effect.gen(function* scratch() {
  const files = yield* FileSystem.FileSystem;
  const home = yield* files.makeTempDirectoryScoped({ prefix: "reeve-test-" });

  return yield* reopen(home);
}).pipe(Effect.provide(platform), Effect.orDie);

export const checkProperty = Effect.fnUntraced(function* checkProperty<
  Ts extends [unknown, ...unknown[]],
  E,
>(
  arbitraries: { [K in keyof Ts]: fc.Arbitrary<Ts[K]> },
  property: (...values: Ts) => Effect.Effect<boolean | void, E, Scope.Scope>,
  parameters?: fc.Parameters<Ts>,
) {
  const context = yield* Effect.context();
  const run = Effect.runPromiseWith(context);

  const predicate = (...values: Ts) => run(Effect.scoped(property(...values)));

  yield* Effect.promise(() =>
    fc.assert(fc.asyncProperty<Ts>(...arbitraries, predicate), parameters),
  );
});

export const localNoon = (day: string) =>
  DateTime.toEpochMillis(
    DateTime.makeZonedUnsafe(
      {
        year: Number(day.slice(0, 4)),
        month: Number(day.slice(5, 7)),
        day: Number(day.slice(8, 10)),
        hour: 12,
      },
      { timeZone: DateTime.zoneMakeLocal(), adjustForTimeZone: true },
    ),
  );
