import { Option, Schema } from "effect";

const Identified = Schema.Struct({ id: Schema.optionalKey(Schema.String) });

const RequestSchema = Schema.Struct({
  _tag: Schema.String,
  row: Schema.optionalKey(Schema.Struct({ transactionId: Schema.String })),
  payee: Schema.optionalKey(Identified),
  rule: Schema.optionalKey(Identified),
  schedule: Schema.optionalKey(Schema.Union([Schema.String, Identified])),
  figure: Schema.optionalKey(Identified),
});

type Request = typeof RequestSchema.Type;

const SUBJECTS = ["payee", "rule", "schedule", "figure"] as const;

const decode = Schema.decodeUnknownOption(RequestSchema);

const isId = Schema.is(Schema.String);

const viewOf = (request: Request) => {
  if (request.row !== undefined) {
    return { kind: "transaction", id: request.row.transactionId };
  }
  for (const kind of SUBJECTS) {
    const subject = request[kind];
    if (subject !== undefined) {
      return { kind, id: isId(subject) ? subject : (subject.id ?? null) };
    }
  }
  return { kind: request._tag.toLowerCase(), id: null };
};

export const paneView = (request: typeof Schema.Unknown.Type) =>
  Option.match(decode(request), { onNone: () => null, onSome: viewOf });
