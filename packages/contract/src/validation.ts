import { HttpApiMiddleware } from "effect/http-api";
import { InvalidRequest, wireError } from "./domain.ts";

export class Validation extends HttpApiMiddleware.Service<Validation>()("reeve/Validation", {
  error: wireError(InvalidRequest),
}) {}
