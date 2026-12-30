import { jsonCodecOf, successSchemaOf } from "@reeve/contract/catalog";
import type { CliCommand, Operation, OperationInput } from "@reeve/contract/catalog";
import { Console, Effect, Path, Predicate, Schema } from "effect";
import { Command, Flag } from "effect/cli";
import { renderSuccess } from "./render.ts";
import { schemaFlags } from "./schema-flags.ts";

export type RunOperation<E, R> = (
  name: string,
  input: OperationInput,
) => Effect.Effect<unknown, E, R>;

const PATH_FIELDS = new Set(["path", "keyPath"]);

const withAbsolutePaths = (path: Path.Path, input: OperationInput): OperationInput =>
  Object.fromEntries(
    Object.entries(input).map(([field, value]) =>
      PATH_FIELDS.has(field) && Predicate.isString(value)
        ? [field, path.resolve(value)]
        : [field, value],
    ),
  );

export const json = Flag.Boolean("json").pipe(
  Flag.withDescription("Print JSON"),
  Flag.withDefault(false),
);

const commandFor = <E, R>(
  name: string,
  operation: Operation,
  cli: CliCommand,
  run: RunOperation<E, R>,
) => {
  const { book: _book, ...fields } = operation.input.fields;
  const flags = schemaFlags(Schema.Struct(fields));

  const encodeSuccess = Schema.encodeUnknownSync(
    jsonCodecOf(successSchemaOf(operation) ?? Schema.Unknown),
  );

  const command = Command.make(
    cli.command.at(-1) ?? name,
    { input: flags.params, json },
    Effect.fn(function* runCommand(parsed: {
      readonly input: Parameters<typeof flags.decode>[0];
      readonly json: boolean;
    }) {
      const path = yield* Path.Path;
      const input = withAbsolutePaths(path, yield* flags.decode(parsed.input));
      const result = yield* run(name, input);
      const lines = parsed.json ? undefined : renderSuccess(name, result);

      yield* lines === undefined
        ? Console.log(JSON.stringify(encodeSuccess(result), null, 2))
        : Effect.forEach(lines, (text) => Console.log(text), { discard: true });
    }),
  ).pipe(
    Command.validate(({ input }) => Effect.asVoid(flags.decode(input))),
    Command.withDescription(cli.description),
  );

  let aliased = command;

  for (const alias of cli.aliases ?? []) {
    aliased = Command.withAlias(aliased, alias);
  }

  return cli.examples === undefined ? aliased : Command.withExamples(aliased, [...cli.examples]);
};

export interface OperationCommand<E, R> {
  readonly words: CliCommand["command"];
  readonly command: ReturnType<typeof commandFor<E, R>>;
}

export const operationCommands = <E, R>(
  operations: Readonly<Record<string, Operation>>,
  run: RunOperation<E, R>,
): OperationCommand<E, R>[] =>
  Object.entries(operations).flatMap(([name, operation]) =>
    operation.cli === undefined
      ? []
      : [
          {
            words: operation.cli.command,
            command: commandFor(name, operation, operation.cli, run),
          },
        ],
  );
