import { Schema } from "effect";

export class RuleError extends Schema.TaggedError<RuleError, { readonly brand: unique symbol }>()(
  "RuleError",
  { type: Schema.String, message: Schema.String },
) {}

export const assert: (test: boolean, type: string, message: string) => asserts test = (
  test,
  type,
  message,
) => {
  if (!test) {
    throw new RuleError({ type, message });
  }
};
