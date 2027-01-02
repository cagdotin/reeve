import { Schema } from "effect";

export class InvalidRequest extends Schema.TaggedError<InvalidRequest>()(
  "InvalidRequest",
  // oxlint-disable-next-line rat-stack-patterns/tagged-error-no-message-only -- InvalidRequest is the HTTP 400 body every client and agent decodes; its fields are the wire contract.
  {
    message: Schema.String,
    userMessage: Schema.optionalKey(Schema.String).annotate({
      description:
        "What a screen shows in place of `message`, for a refusal whose `message` carries ids.",
    }),
  },
  { httpApiStatus: 400 },
) {}
