import { Schema } from "effect";

export class ServerMismatch extends Schema.TaggedError<ServerMismatch>()("ServerMismatch", {
  url: Schema.String,
  version: Schema.String,
  expected: Schema.String,
}) {
  override get message(): string {
    return `The reeve server at ${this.url} is version ${this.version}, and this reeve is ${this.expected}. What they send each other has changed between the two. Restart the server from this version, or stop it.`;
  }
}
