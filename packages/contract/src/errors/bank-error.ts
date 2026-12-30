import { Schema } from "effect";

export class BankError extends Schema.TaggedError<BankError>()(
  "BankError",
  {
    message: Schema.String,
    code: Schema.NullOr(Schema.String).annotate({
      description: "The provider's error code, or the HTTP status when it gave none.",
    }),
  },
  { httpApiStatus: 502 },
) {}
