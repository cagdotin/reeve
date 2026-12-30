import { Schema } from "effect";

export class MissingInvariantValue extends Schema.TaggedError<
  MissingInvariantValue,
  { readonly brand: unique symbol }
>()("MissingInvariantValue", { got: Schema.Literals(["null", "undefined"]) }) {
  override get message() {
    return `A value the engine's own data guarantees was ${this.got}. Fix: find the query or index that stopped producing it.`;
  }
}

export const defined = <T>(value: T | null | undefined): T => {
  if (value === null || value === undefined) {
    throw new MissingInvariantValue({ got: value === null ? "null" : "undefined" });
  }

  return value;
};
