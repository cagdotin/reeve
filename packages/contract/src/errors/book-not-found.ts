import { Schema } from "effect";

export class BookNotFound extends Schema.TaggedError<BookNotFound>()(
  "BookNotFound",
  { book: Schema.String },
  { httpApiStatus: 404 },
) {
  override get message(): string {
    return `No book ${this.book}`;
  }
}
