import { Schema } from "effect";
import { describeFailure, FailureSchema } from "#api/failure";

export class ProductsRefused extends Schema.TaggedError<
  ProductsRefused,
  { readonly brand: unique symbol }
>()("ProductsRefused", { ...FailureSchema.fields, cause: Schema.Defect() }) {}

export const refused = (cause: { readonly message: string }) =>
  new ProductsRefused({ ...describeFailure(cause), cause });
