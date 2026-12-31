import { NodeFileSystem, NodePath } from "@effect/platform-node";
import * as fc from "fast-check";
import { DateTime, Effect, FileSystem, Layer, Path, Schema } from "effect";
import type { Context, Scope } from "effect";
// @effect-diagnostics-next-line nodeBuiltinImport:off -- a page of a book is overwritten in place, which FileSystem has no call for.
import { closeSync, openSync, writeSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import type { BudgetMonth } from "@reeve/contract";
import { catalog } from "@reeve/contract/catalog";
import type { OperationName } from "@reeve/contract/catalog";
import type { Input, Output } from "@reeve/contract/operations";
import { assert } from "vitest";
import { Books } from "../src/books.ts";
import { rowReader } from "../src/db/rows.ts";
import { runOperation } from "../src/operations.ts";

export const writeOlderRule = (file: string, rule: string, actions: readonly unknown[]) => {
  const client = new DatabaseSync(file);
  client.prepare("UPDATE rules SET actions = ? WHERE id = ?").run(JSON.stringify(actions), rule);
  client.close();
};

export const writeDoubledPayee = (file: string, id: string, name: string) => {
  const client = new DatabaseSync(file);
  client.prepare("INSERT INTO payees (id, name) VALUES (?, ?)").run(id, name);
  client.close();
};

const RootPage = rowReader(Schema.Struct({ rootpage: Schema.Finite, page_size: Schema.Finite }));

export const damageTable = ({ file }: { readonly file: string }, table: string) => {
  const client = new DatabaseSync(file);
  client.exec("PRAGMA wal_checkpoint(TRUNCATE)");
  const { rootpage, page_size: size } = RootPage.one(
    client.prepare(
      "SELECT rootpage, page_size FROM sqlite_master, pragma_page_size WHERE type = 'table' AND name = ?",
    ),
    table,
  );
  client.close();
  const descriptor = openSync(file, "r+");
  writeSync(descriptor, Buffer.alloc(size, 0xff), 0, size, (rootpage - 1) * size);
  closeSync(descriptor);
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

const Failure = Schema.Struct({ _tag: Schema.String, message: Schema.String });

export type OperationFailure = typeof Failure.Type;

export type { Input, Output } from "@reeve/contract/operations";

const LooseFields = Schema.Record(Schema.String, Schema.Unknown);

export type LooseInput = typeof LooseFields.Type;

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
    home().call(name, { book: book(), ...input });

export interface Scratch {
  readonly home: string;
  readonly files: FileSystem.FileSystem;
  readonly path: Path.Path;
  readonly books: Context.Context<Books>;
  readonly call: Call;
  readonly run: (name: string, input?: LooseInput) => Effect.Effect<unknown, OperationFailure>;
  readonly fails: (name: string, input?: LooseInput) => Effect.Effect<OperationFailure>;
}

export const platform = Layer.mergeAll(NodeFileSystem.layer, NodePath.layer);

export const sha256 = (bytes: Uint8Array<ArrayBuffer>) =>
  Effect.promise(() => crypto.subtle.digest("SHA-256", bytes)).pipe(
    Effect.map((digest) => Buffer.from(digest).toString("hex")),
  );

const isOutput = <K extends OperationName>(name: K, answer: unknown): answer is Output<K> => {
  const { success } = catalog[name];
  return !Schema.isSchema(success) || Schema.is(success)(answer);
};

export const reopen = (home: string): Effect.Effect<Scratch, never, Scope.Scope> =>
  Effect.gen(function* openBooks() {
    const files = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const books = yield* Layer.build(Books.layer({ home }));
    const run = (name: string, input: LooseInput = {}) =>
      runOperation(name, input).pipe(Effect.provide(books));
    const call = <K extends OperationName>(name: K, input?: Input<K>) =>
      runOperation(name, input ?? {}).pipe(
        Effect.provide(books),
        Effect.filterOrElse(
          (answer) => isOutput(name, answer),
          () => Effect.die(new Error(`${name} answered outside its contract`)),
        ),
      );

    const fails = (name: string, input: LooseInput = {}) =>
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
  property: (...values: Ts) => Effect.Effect<unknown, E, Scope.Scope>,
  parameters?: fc.Parameters<Ts>,
) {
  const context = yield* Effect.context();
  const run = Effect.runPromiseWith(context);
  const predicate = (...values: Ts) =>
    run(Effect.scoped(property(...values)).pipe(Effect.map((verdict) => verdict !== false)));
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
