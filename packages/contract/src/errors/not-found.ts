import { Schema } from "effect";

export class NotFound extends Schema.TaggedError<NotFound>()(
  "NotFound",
  { entity: Schema.String, id: Schema.String },
  { httpApiStatus: 404 },
) {
  override get message(): string {
    return `No ${this.entity} with id ${this.id}`;
  }
}
