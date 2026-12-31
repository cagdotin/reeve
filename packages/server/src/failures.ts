import { InvalidRequest, StorageError, wireError } from "@reeve/contract";
import { Cause, Effect, Exit, Predicate, Schema } from "effect";
import { HttpRouter, HttpServerError, HttpServerRequest, HttpServerResponse } from "effect/http";
import { HttpApiError } from "effect/http-api";

const encodeInvalidRequest = Schema.encodeSync(wireError(InvalidRequest));

export const invalidRequest = (message: string, status: number) =>
  HttpServerResponse.jsonUnsafe(encodeInvalidRequest(new InvalidRequest({ message })), { status });

const encodeStorageError = Schema.encodeSync(wireError(StorageError));

const messageOf = (cause: Cause.Cause<unknown>) => {
  const error = Cause.squash(cause);
  if (HttpApiError.HttpApiSchemaError.is(error)) {
    return `reeve could not write its answer: ${error.cause.message}`;
  }
  return error instanceof Error ? error.message : String(error);
};

const bodyOf = ({ body }: HttpServerResponse.HttpServerResponse) =>
  Predicate.isTagged(body, "Uint8Array") ? new TextDecoder().decode(body.body) : "(no body)";

const log500 = Effect.fnUntraced(function* log500(why: string | Cause.Cause<unknown>) {
  const { method, url } = yield* HttpServerRequest.HttpServerRequest;
  yield* Effect.logError(`${method} ${url} answered 500`, why);
});

export const ReadableServerErrors = HttpRouter.middleware(
  (httpEffect) =>
    Effect.gen(function* readableServerErrors() {
      const answered = yield* Effect.exit(httpEffect);
      if (Exit.isSuccess(answered)) {
        if (answered.value.status === 500) {
          yield* log500(bodyOf(answered.value));
        }
        return answered.value;
      }
      const { cause } = answered;
      const [response] = yield* HttpServerError.causeResponse(cause);
      if (response.status !== 500) {
        return yield* answered;
      }
      yield* log500(cause);
      const message = messageOf(cause);
      return HttpServerResponse.jsonUnsafe(
        encodeStorageError(new StorageError({ message, cause: message })),
        { status: 500 },
      );
    }),
  { global: true },
);
