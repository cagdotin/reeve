import { Schema } from "effect";

export class NoServer extends Schema.TaggedError<NoServer, { readonly brand: unique symbol }>()(
  "NoServer",
  { title: Schema.String, detail: Schema.String },
) {}

export const isNoServer = Schema.is(NoServer);
