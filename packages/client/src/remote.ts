import {
  BookNotFound,
  InvalidRequest,
  ServerUnavailable,
  StorageError,
  wireErrorsOf,
} from "@reeve/contract";
import {
  INPUT_PARSE_OPTIONS,
  jsonCodecOf,
  pathParams,
  successSchemaOf,
} from "@reeve/contract/catalog";
import type { Operation, OperationInput } from "@reeve/contract/catalog";
import { ApiError, createClient } from "@reeve/contract/client";
import type { RequestParts } from "@reeve/contract/client";
import { Effect, Predicate, Schema } from "effect";
import type { Backend, ClientError } from "./backend.ts";
import { isClientError } from "./backend.ts";

const COMMON_ERRORS = [InvalidRequest, BookNotFound, StorageError];

const errorCodecs = new WeakMap<Schema.Top, Schema.Codec<unknown, unknown>>();

const APP_ERRORS = Schema.Union(COMMON_ERRORS).annotate({
  description: "An endpoint outside the catalog fails with the common errors only.",
});

const errorCodec = (error: Schema.Top) => {
  let codec = errorCodecs.get(error);

  if (codec === undefined) {
    codec = Schema.Union([...wireErrorsOf(error), ...wireErrorsOf(APP_ERRORS)]);
    errorCodecs.set(error, codec);
  }

  return codec;
};

const errorCode = (cause: unknown): string | undefined =>
  Predicate.hasProperty(cause, "cause") &&
  Predicate.hasProperty(cause.cause, "code") &&
  Predicate.isString(cause.cause.code)
    ? cause.cause.code
    : undefined;

const unreachable = (url: string, cause: unknown) => {
  const code = errorCode(cause);

  return new ServerUnavailable({
    url,
    reason: `closed the connection${code === undefined ? "" : ` (${code})`}. Try again, or stop it.`,
  });
};

const unreadableAnswer = (url: string, cause: ApiError) =>
  new ServerUnavailable({
    url,
    reason: `answered ${cause.status} with ${JSON.stringify(cause.body) ?? "no body"}, which reeve does not send. Restart it.`,
  });

const decodeFailure = (url: string, error: Schema.Top, cause: ApiError) =>
  Schema.decodeUnknownEffect(errorCodec(error))(cause.body).pipe(
    Effect.catchTag("SchemaError", () => Effect.fail(unreadableAnswer(url, cause))),
    Effect.flatMap((decoded) =>
      Effect.fail(isClientError(decoded) ? decoded : unreadableAnswer(url, cause)),
    ),
  );

const send = <A>(url: string, error: Schema.Top, call: () => Promise<A>) =>
  Effect.tryPromise({
    try: call,
    catch: (cause) => (cause instanceof ApiError ? cause : unreachable(url, cause)),
  }).pipe(
    Effect.catchIf(
      (cause): cause is ApiError => cause instanceof ApiError,
      (cause) => decodeFailure(url, error, cause),
    ),
  );

const unreadableResult = (url: string, cause: Schema.SchemaError) =>
  new ServerUnavailable({
    url,
    reason: `answered with a result reeve cannot read (${cause.message}). Restart it.`,
  });

const encodeInput = (operation: Operation) => {
  const encode = Schema.encodeUnknownEffect(jsonCodecOf(operation.input));
  const asObject = Schema.decodeUnknownEffect(Schema.JsonObject);

  return (input: OperationInput) =>
    encode(input, INPUT_PARSE_OPTIONS).pipe(
      Effect.flatMap((encoded) => asObject(encoded)),
      Effect.mapError((cause) => new InvalidRequest({ message: cause.message })),
    );
};

const requestOf = (operation: Operation, input: Schema.JsonObject): RequestParts => {
  const inPath = pathParams(operation.http);
  const params = Object.fromEntries(inPath.map((key) => [key, String(input[key])]));
  const rest = Object.fromEntries(Object.entries(input).filter(([key]) => !inPath.includes(key)));
  const hasRest = Object.keys(operation.input.fields).some((key) => !inPath.includes(key));

  if (!hasRest) {
    return { params };
  }

  return operation.http.method === "GET" ? { params, query: rest } : { params, payload: rest };
};

const decodeSuccess = (url: string, operation: Operation) => {
  const schema = successSchemaOf(operation);
  const decode = Schema.decodeUnknownEffect(jsonCodecOf(schema ?? Schema.Unknown));

  return (value: Effect.Effect<unknown, ClientError>) =>
    value.pipe(
      Effect.flatMap((answer) =>
        decode(answer).pipe(Effect.mapError((cause) => unreadableResult(url, cause))),
      ),
    );
};

export const remoteBackend = (url: string): Backend => {
  const client = createClient(url);

  return {
    run: (_name, operation, input) =>
      Effect.gen(function* run() {
        const encoded = yield* encodeInput(operation)(input);
        const key = `${operation.http.method} /api${operation.http.path}`;

        return yield* send(url, operation.error, () =>
          client.send(key, requestOf(operation, encoded)),
        ).pipe(decodeSuccess(url, operation));
      }),
  };
};
