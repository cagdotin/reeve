import { Effect, Match, Option, Predicate, Schema, SchemaAST } from "effect";
import { CLI_ANNOTATION, CliField, INPUT_PARSE_OPTIONS } from "@reeve/contract/catalog";
import { Argument, CliError, Flag } from "effect/cli";
import type { Param } from "effect/cli";

type Slot = Option.Option<unknown>;

type SlotParam = Param.Param<Param.ParamKind, Slot>;

interface SchemaFlags<A> {
  readonly params: Readonly<Record<string, SlotParam>>;
  readonly decode: (
    parsed: Readonly<Record<string, Slot>>,
  ) => Effect.Effect<A, CliError.ValidationError>;
}

const TextKind = Schema.TaggedStruct("text", {});

const NumberKind = Schema.TaggedStruct("number", {});

const BooleanKind = Schema.TaggedStruct("boolean", {});

const ChoiceKind = Schema.TaggedStruct("choice", { choices: Schema.Array(Schema.String) });

const ListKind = Schema.TaggedStruct("list", {}).annotate({
  description: "A list's items come as repeated flags, comma lists or both, which its help says.",
});

const FileKind = Schema.TaggedStruct("file", {}).annotate({
  description: "The flag names a JSON file that holds the value.",
});

const ValueKindSchema = Schema.Union([
  TextKind,
  NumberKind,
  BooleanKind,
  ChoiceKind,
  ListKind,
  FileKind,
]);

type ValueKind = typeof ValueKindSchema.Type;

type ScalarKind = Exclude<ValueKind, typeof ListKind.Type>;

const isChoice = Schema.is(ChoiceKind);

interface Field {
  readonly key: string;
  readonly name: string;
  readonly kind: ValueKind;
  readonly optional: boolean;
  readonly nullable: boolean;
  readonly cli: CliField;
  readonly description: string | undefined;
}

const unsupported = (key: string, why: string) =>
  new Error(`Field "${key}" has no command-line form: ${why}`);

const kebab = (key: string) =>
  key
    .replaceAll("_", "-")
    .replaceAll(/(?<before>[a-z0-9])(?<capital>[A-Z])/gu, "$<before>-$<capital>")
    .toLowerCase();

const isStringLiteral = (
  ast: SchemaAST.AST,
): ast is SchemaAST.Literal & { readonly literal: string } =>
  SchemaAST.isLiteral(ast) && Predicate.isString(ast.literal);

const choice = (values: readonly SchemaAST.AST[]): ValueKind | undefined =>
  values.every(isStringLiteral)
    ? ChoiceKind.make({ choices: values.map((member) => member.literal) })
    : undefined;

const kindOf = (values: readonly SchemaAST.AST[]): ValueKind | undefined => {
  const [value, ...others] = values;
  if (value === undefined) {
    return undefined;
  }
  if (others.length > 0) {
    return choice(values);
  }
  if (SchemaAST.isString(value)) {
    return TextKind.make({});
  }
  if (SchemaAST.isNumber(value)) {
    return NumberKind.make({});
  }
  if (SchemaAST.isBoolean(value)) {
    return BooleanKind.make({});
  }
  if (SchemaAST.isUnion(value)) {
    return choice(value.types);
  }
  if (isStringLiteral(value)) {
    return choice([value]);
  }
  const isStringArray =
    SchemaAST.isArrays(value) &&
    value.elements.length === 0 &&
    value.rest.length === 1 &&
    value.rest.every((item) => SchemaAST.isString(item) || isChoice(kindOf([item])));
  return isStringArray ? ListKind.make({}) : undefined;
};

const valueKind = (key: string, values: readonly SchemaAST.AST[]): ValueKind => {
  const kind = kindOf(values);
  if (kind === undefined) {
    throw unsupported(key, "it is not a string, number, boolean, string literals or string array");
  }
  return kind;
};

const isAbsent = (member: SchemaAST.AST) =>
  SchemaAST.isNull(member) || SchemaAST.isUndefined(member);

const field = (key: string, ast: SchemaAST.AST): Field => {
  const members = SchemaAST.isUnion(ast) ? ast.types : [ast];
  const cliField = Option.getOrElse(
    Schema.decodeUnknownOption(CliField)(SchemaAST.resolve(ast)?.[CLI_ANNOTATION]),
    (): CliField => ({}),
  );
  const values = members.filter((member) => !isAbsent(member));
  return {
    key,
    name: kebab(key),
    kind: cliField.file === true ? FileKind.make({}) : valueKind(key, values),
    optional: SchemaAST.isOptional(ast),
    nullable: members.some(SchemaAST.isNull),
    cli: cliField,
    description: SchemaAST.resolveDescription(ast),
  };
};

const listItems = (text: string) =>
  text
    .split(",")
    .map((item) => item.trim())
    .filter((item) => item !== "");

const scalarFlag = (name: string, kind: ScalarKind): Flag.Flag<unknown> =>
  Match.valueTags(kind, {
    text: (): Flag.Flag<unknown> => Flag.String(name),
    number: (): Flag.Flag<unknown> => Flag.Finite(name),
    boolean: (): Flag.Flag<unknown> => Flag.Boolean(name),
    choice: ({ choices }): Flag.Flag<unknown> => Flag.Literals(name, choices),
    file: (): Flag.Flag<unknown> => Flag.FileParse(name, { format: "json" }),
  });

const argumentOf = ({ key, name, kind }: Field): Argument.Argument<unknown> =>
  Match.valueTags(kind, {
    text: (): Argument.Argument<unknown> => Argument.String(name),
    number: (): Argument.Argument<unknown> => Argument.Finite(name),
    choice: ({ choices }): Argument.Argument<unknown> => Argument.Literals(name, choices),
    boolean: ({ _tag }): Argument.Argument<unknown> => {
      throw unsupported(key, `a ${_tag} cannot be positional`);
    },
    list: ({ _tag }): Argument.Argument<unknown> => {
      throw unsupported(key, `a ${_tag} cannot be positional`);
    },
    file: ({ _tag }): Argument.Argument<unknown> => {
      throw unsupported(key, `a ${_tag} cannot be positional`);
    },
  });

const positionalParam = (spec: Field): SlotParam => {
  if (spec.nullable) {
    throw unsupported(spec.key, "a positional argument cannot be cleared");
  }
  const argument =
    spec.description === undefined
      ? argumentOf(spec)
      : Argument.withDescription(argumentOf(spec), spec.description);
  return spec.optional ? Argument.optional(argument) : argument.pipe(Argument.map(Option.some));
};

const described = <A>(spec: Field, flag: Flag.Flag<A>): Flag.Flag<A> =>
  flag.pipe(
    (self) =>
      spec.description === undefined ? self : Flag.withDescription(self, spec.description),
    (self) => (spec.cli.alias === undefined ? self : Flag.withAlias(self, spec.cli.alias)),
  );

const withHint = (spec: Field, hint: string): Field => ({
  ...spec,
  description: [spec.description, hint].filter((part) => part !== undefined).join("; "),
});

const isList = Schema.is(ListKind);

const isFile = Schema.is(FileKind);

const isBooleanKind = Schema.is(BooleanKind);

const listParam = (spec: Field, mayBeAbsent: boolean): SlotParam =>
  described(withHint(spec, "repeat it or separate with commas"), Flag.String(spec.name)).pipe(
    Flag.atLeast(0),
    Flag.map((values) =>
      mayBeAbsent && values.length === 0 ? Option.none() : Option.some(values.flatMap(listItems)),
    ),
  );

const scalarParam = (spec: Field, kind: ScalarKind, mayBeAbsent: boolean): SlotParam => {
  const flag = described(
    isFile(kind) ? withHint(spec, "a JSON file that holds them") : spec,
    scalarFlag(spec.name, kind),
  );
  if (mayBeAbsent) {
    return Flag.optional(flag);
  }
  return isBooleanKind(kind)
    ? flag.pipe(Flag.withDefault(false), Flag.map(Option.some))
    : flag.pipe(Flag.map(Option.some));
};

const flagParam = (spec: Field): SlotParam => {
  const mayBeAbsent = spec.optional || spec.nullable;
  const { kind } = spec;
  return isList(kind) ? listParam(spec, mayBeAbsent) : scalarParam(spec, kind, mayBeAbsent);
};

const clearParam = (spec: Field): SlotParam =>
  Flag.Boolean(`no-${spec.name}`).pipe(
    Flag.withoutNegation,
    Flag.withDescription(spec.cli.clear ?? `Clear --${spec.name}`),
    Flag.withDefault(false),
    Flag.map((clear) => (clear ? Option.some(null) : Option.none())),
  );

const clearKey = (key: string) => `${key}:clear`;

export const schemaFlags = <Fields extends Schema.Struct.Fields>(
  schema: Schema.Struct<Fields>,
): SchemaFlags<Schema.Struct<Fields>["Type"]> => {
  const fields = Object.entries(schema.fields).flatMap(([key, member]) => {
    try {
      const spec = field(key, member.ast);
      return spec.cli.omit === true ? [] : [spec];
    } catch (error) {
      if (SchemaAST.isOptional(member.ast)) {
        return [];
      }
      throw error;
    }
  });
  const params: Record<string, SlotParam> = {};
  for (const spec of fields) {
    params[spec.key] = spec.cli.positional === true ? positionalParam(spec) : flagParam(spec);
    if (spec.nullable) {
      params[clearKey(spec.key)] = clearParam(spec);
    }
  }

  const decodeInput = Schema.decodeUnknownEffect(
    // SAFETY: an operation's input is plain data, so decoding it needs no services.
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a generic Struct<Fields> leaves its decoding services unknown to the compiler.
    schema as Schema.Struct<Fields> & Schema.Decoder<Schema.Struct<Fields>["Type"]>,
  );

  const decode = Effect.fnUntraced(function* decodeParsed(parsed: Readonly<Record<string, Slot>>) {
    const input: [string, unknown][] = [];
    for (const spec of fields) {
      const value = parsed[spec.key] ?? Option.none();
      const clear = parsed[clearKey(spec.key)] ?? Option.none();
      if (Option.isSome(value) && Option.isSome(clear)) {
        return yield* new CliError.ValidationError({
          message: `Give --${spec.name} or --no-${spec.name}, not both`,
        });
      }
      const given = Option.orElse(value, () => clear);
      if (Option.isSome(given)) {
        input.push([spec.key, given.value]);
      }
    }
    return yield* decodeInput(Object.fromEntries(input), INPUT_PARSE_OPTIONS).pipe(
      Effect.mapError((error) => new CliError.ValidationError({ message: error.message })),
    );
  });
  return { params, decode };
};
