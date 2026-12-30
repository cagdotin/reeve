import { Schema } from "effect";
import { describeFailure, FailureSchema } from "./failure.ts";

export class RequestFailed extends Schema.TaggedError<
  RequestFailed,
  { readonly brand: unique symbol }
>()("RequestFailed", { ...FailureSchema.fields, cause: Schema.Defect() }) {}

export const requestFailed = (problem: { readonly message: string }) =>
  new RequestFailed({ ...describeFailure(problem), cause: problem });
