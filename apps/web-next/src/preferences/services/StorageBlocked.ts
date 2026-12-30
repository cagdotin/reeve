import { Schema } from "effect";

export class StorageBlocked extends Schema.TaggedError<
  StorageBlocked,
  { readonly brand: unique symbol }
>()("StorageBlocked", {
  key: Schema.String,
  cause: Schema.Defect(),
}) {
  override get message() {
    return `The browser refused to keep ${this.key}`;
  }
}
