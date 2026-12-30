import { Schema } from "effect";

export class ServerUnavailable extends Schema.TaggedError<ServerUnavailable>()(
  "ServerUnavailable",
  { url: Schema.String, reason: Schema.String },
) {
  override get message(): string {
    return `The reeve server at ${this.url} ${this.reason}`;
  }
}
