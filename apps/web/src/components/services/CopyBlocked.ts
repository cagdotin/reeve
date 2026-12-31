import { Schema } from "effect";

export const COPY_BLOCKED = "The browser did not let reeve copy this";

export class CopyBlocked extends Schema.TaggedError<
  CopyBlocked,
  { readonly brand: unique symbol }
>()("CopyBlocked", { message: Schema.Literal(COPY_BLOCKED), cause: Schema.Defect() }) {}
