import { Schema } from "effect";

export class DiagramFailed extends Schema.TaggedError<
  DiagramFailed,
  { readonly brand: unique symbol }
>()("DiagramFailed", { cause: Schema.Defect() }) {}
