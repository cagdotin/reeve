import { Option, Schema, SchemaTransformation } from "effect";

const decodeJson = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.Unknown));

const isText = Schema.is(Schema.String);

const readText = (raw: string): string =>
  Option.match(decodeJson(raw), {
    onNone: () => raw,
    onSome: (value) => (isText(value) ? value : raw),
  });

const writeText = (text: string): string =>
  Option.isSome(decodeJson(text)) ? JSON.stringify(text) : text;

export const TextParam = Schema.optional(
  Schema.String.pipe(
    Schema.decodeTo(
      Schema.String,
      SchemaTransformation.transform({ decode: readText, encode: writeText }),
    ),
  ),
);

export const JsonParam = <S extends Schema.Codec<unknown, unknown>>(value: S) =>
  Schema.optional(Schema.fromJsonString(value));

export const IdsParam = JsonParam(Schema.Array(Schema.String));

export const MonthParam = Schema.optional(
  Schema.String.pipe(Schema.check(Schema.isPattern(/^\d{4}-\d{2}$/u))),
);

export const DayParam = Schema.optional(
  Schema.String.pipe(Schema.check(Schema.isPattern(/^\d{4}-\d{2}-\d{2}$/u))),
);

export const RangeParam = Schema.optional(
  Schema.String.pipe(Schema.check(Schema.isPattern(/^(?:all|custom|[1-9]\d{0,2})$/u))),
);
