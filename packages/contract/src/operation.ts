import { Effect, Schema } from "effect";
import type { SchemaAST } from "effect";
import { BookNotFound, InvalidRequest, NotFound, StorageError } from "./domain.ts";

const CliFieldSchema = Schema.Struct({
  positional: Schema.optionalKey(Schema.Boolean).annotate({
    description: "An argument taken by position, in field order, instead of a `--flag`.",
  }),
  alias: Schema.optionalKey(Schema.String).annotate({
    description: "A one-letter short form: `p` for `-p`.",
  }),
  clear: Schema.optionalKey(Schema.String).annotate({
    description: "The help of `--no-<name>`, which sets a nullable field to null.",
  }),
  file: Schema.optionalKey(Schema.Boolean).annotate({
    description:
      "The flag names a JSON file that holds the value: for a list of structs, which no flag can spell.",
  }),
  omit: Schema.optionalKey(Schema.Boolean).annotate({
    description: "No flag at all: a secret on a command line lands in the shell's history.",
  }),
}).annotate({
  description:
    "How a field of an operation's input appears on the command line, beyond its name and type.",
});

export type CliField = typeof CliFieldSchema.Type;

export { CliFieldSchema as CliField };

export const CLI_ANNOTATION = "reeve/cli";

export const cli = (field: CliField) => ({ [CLI_ANNOTATION]: field });

export const AccountScopeFields = {
  account: Schema.optionalKey(Schema.String).annotate({
    description: "Only this account",
    ...cli({ alias: "a" }),
  }),
  onBudget: Schema.optionalKey(Schema.Boolean).annotate({
    description: "Only budget accounts (true) or only off-budget ones (false)",
  }),
};

const FileSuccessMarker = Schema.TaggedStruct("File", {}).make({});

export type FileSuccess = typeof FileSuccessMarker;

export { FileSuccessMarker as FileSuccess };

export interface Http {
  readonly method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  readonly path: `/${string}`;
}

export interface CliCommand {
  readonly command: readonly [string, ...string[]];
  readonly description: string;
  readonly aliases?: readonly string[];
  readonly examples?: readonly { readonly command: string; readonly description: string }[];
}

export interface Operation {
  readonly description: string;
  readonly readonly: boolean;
  readonly destructive?: boolean;
  readonly idempotent?: boolean;
  readonly network?: true;
  readonly opensOwnWrites?: true;
  readonly writesFiles?: true;
  readonly input: Schema.Struct<Schema.Struct.Fields>;
  readonly success: Schema.Top | FileSuccess;
  readonly error: Schema.Top;
  readonly http: Http;
  readonly cli?: CliCommand;
}

export const BookField = Schema.optionalKey(Schema.String).annotate({
  description:
    "Book id, as list_books gives it; omit it (or ~ in an HTTP path) for the default book.",
});

export const IdField = (description: string) =>
  Schema.String.annotate({ description, ...cli({ positional: true }) });

export const inBook = <const Errors extends readonly Schema.Top[]>(...errors: Errors) =>
  Schema.Union([BookNotFound, StorageError, InvalidRequest, NotFound, ...errors]);

export const INPUT_PARSE_OPTIONS = {
  errors: "all",
  onExcessProperty: "error",
} as const satisfies SchemaAST.ParseOptions;

const compileInputCheck = (operation: Operation) =>
  Schema.decodeUnknownEffect(Schema.toType(operation.input));

const inputChecks = new WeakMap<Operation, ReturnType<typeof compileInputCheck>>();

export const checkInput = (
  operation: Operation,
  // oxlint-disable-next-line anti-slop/no-unknown-parameters -- checkInput is the boundary that decodes a caller's input against the operation's schema.
  input: unknown,
): Effect.Effect<OperationInput, InvalidRequest> => {
  let check = inputChecks.get(operation);
  if (check === undefined) {
    check = compileInputCheck(operation);
    inputChecks.set(operation, check);
  }
  return check(input, INPUT_PARSE_OPTIONS).pipe(
    Effect.mapError((issue) => new InvalidRequest({ message: issue.message })),
  );
};

export type OperationInput = Operation["input"]["Type"];

export const jsonCodecOf = (schema: Schema.Top): Schema.Codec<unknown, unknown> =>
  // SAFETY: every catalog schema is plain data, so its JSON codec needs no service to decode or encode.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion, anti-slop/no-chained-type-assertions -- Operation types its schemas as Schema.Top, whose services are unknown to the compiler.
  Schema.toCodecJson(schema) as unknown as Schema.Codec<unknown, unknown>;

export const successSchemaOf = (operation: Operation): Schema.Top | null =>
  Schema.isSchema(operation.success) ? operation.success : null;

export const DEFAULT_BOOK = "~";

export const inOneBook = (operation: Operation): boolean => "book" in operation.input.fields;

export const pathParams = (http: Http): string[] =>
  http.path
    .split("/")
    .filter((segment) => segment.startsWith(":"))
    .map((segment) => segment.slice(1));
