import { InvalidRequest, wireError } from "@reeve/contract";
import { Schema } from "effect";
import { HttpServerResponse } from "effect/http";

const encodeInvalidRequest = Schema.encodeSync(wireError(InvalidRequest));

export const invalidRequest = (message: string, status: number) =>
  HttpServerResponse.jsonUnsafe(encodeInvalidRequest(new InvalidRequest({ message })), { status });
