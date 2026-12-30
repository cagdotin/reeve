import { Schema } from "effect";

export class RouteNotFound extends Schema.TaggedError<RouteNotFound>()(
  "RouteNotFound",
  { route: Schema.String },
  { httpApiStatus: 404 },
) {
  override get message(): string {
    return `No route ${this.route}`;
  }
}
