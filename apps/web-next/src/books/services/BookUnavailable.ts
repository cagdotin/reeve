import { Schema } from "effect";
import { FailureSchema } from "#api/failure";

export class BookUnavailable extends Schema.TaggedError<
  BookUnavailable,
  { readonly brand: unique symbol }
>()("BookUnavailable", { ...FailureSchema.fields, cause: Schema.Defect() }) {}
