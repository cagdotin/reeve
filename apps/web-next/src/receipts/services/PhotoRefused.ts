import { Schema } from "effect";
import { describeFailure, FailureSchema } from "#api/failure";

export class PhotoRefused extends Schema.TaggedError<
  PhotoRefused,
  { readonly brand: unique symbol }
>()("PhotoRefused", { ...FailureSchema.fields, cause: Schema.Defect() }) {}

export const refused = (cause: { readonly message: string }) =>
  new PhotoRefused({ ...describeFailure(cause), cause });
