import { InvalidRequest, ServerMismatch, ServerUnavailable } from "@reeve/contract";
import type { ServerInfo, StorageError } from "@reeve/contract";
import { VERSION } from "@reeve/contract/api";
import {
  availableCatalog,
  inOneBook,
  isOperationEnabled,
  pathParams,
} from "@reeve/contract/catalog";
import type { Operation, OperationInput } from "@reeve/contract/catalog";
import { pathParamProblem } from "@reeve/contract/client";
import { Books, DEFAULT_BOOK, readServerInfo } from "@reeve/engine";
import { Context, Duration, Effect, Layer, Option, Predicate, Schema, pipe } from "effect";
import type { Scope } from "effect";
import { FetchHttpClient, HttpClient } from "effect/http";
import type { HttpClientError } from "effect/http";
import type { Backend, ClientError } from "./backend.ts";
import { embeddedBackend } from "./embedded.ts";
import { remoteBackend } from "./remote.ts";

export interface ConnectOptions {
  readonly home: string;
}

export class Connection extends Context.Service<
  Connection,
  {
    readonly operations: Readonly<Record<string, Operation>>;
    readonly run: (name: string, input: OperationInput) => Effect.Effect<unknown, ClientError>;
  }
>()("@reeve/client/connect/Connection") {
  static readonly layer = (options: ConnectOptions) => Layer.effect(Connection, connect(options));
}

const PROBE_TIMEOUT = Duration.seconds(2);

const isRunning = (pid: number) => {
  try {
    process.kill(pid, 0);

    return true;
  } catch (error) {
    return Predicate.hasProperty(error, "code") && error.code === "EPERM";
  }
};

const errorCode = (cause: unknown): string | undefined =>
  Predicate.hasProperty(cause, "cause") &&
  Predicate.hasProperty(cause.cause, "code") &&
  Predicate.isString(cause.cause.code)
    ? cause.cause.code
    : undefined;

const HealthBody = Schema.Struct({
  version: Schema.String,
  capabilities: Schema.optionalKey(Schema.Unknown),
}).annotate({ description: "The part of `/api/health` every reeve version answers with." });

const decodeHealth = Schema.decodeUnknownOption(HealthBody);

interface HealthAnswer {
  readonly status: number;
  readonly body: unknown;
}

const readHealth = (url: string): Effect.Effect<HealthAnswer, HttpClientError.HttpClientError> =>
  HttpClient.get(`${url}/api/health`).pipe(
    Effect.flatMap((response) =>
      response.json.pipe(
        Effect.orElseSucceed(() => null),
        Effect.map((body): HealthAnswer => ({ status: response.status, body })),
      ),
    ),
    Effect.provide(FetchHttpClient.layer),
  );

const probe = Effect.fn("probe")(function* probeServer(info: ServerInfo) {
  const unavailable = (reason: string) =>
    new ServerUnavailable({ url: info.url, reason: `(pid ${info.pid}) ${reason}` });

  const answer = yield* readHealth(info.url).pipe(
    Effect.timeoutOption(PROBE_TIMEOUT),
    Effect.flatMap(
      Option.match({
        onNone: () =>
          Effect.fail(
            unavailable(
              `does not answer within ${Duration.toSeconds(PROBE_TIMEOUT)} s. Stop it, or wait for it to answer.`,
            ),
          ),
        onSome: (health) => Effect.succeed(Option.some(health)),
      }),
    ),
    Effect.catchTag("HttpClientError", (error) => {
      const code = errorCode(error.reason);

      return code === "ECONNREFUSED"
        ? Effect.succeed(Option.none<HealthAnswer>())
        : Effect.fail(
            unavailable(
              `cannot be reached (${code ?? error.message}). Stop it, or start it again.`,
            ),
          );
    }),
  );

  if (Option.isNone(answer)) {
    return Option.none<{ readonly operations: boolean }>();
  }

  const { status, body } = answer.value;
  const health = decodeHealth(body);

  if (status !== 200 || Option.isNone(health)) {
    return yield* unavailable(
      `answers /api/health with ${status}, not as reeve does. Stop it, or free its port.`,
    );
  }

  const { version, capabilities } = health.value;

  if (version !== VERSION) {
    return yield* new ServerMismatch({ url: info.url, version, expected: VERSION });
  }

  return Option.some({
    operations:
      Predicate.hasProperty(capabilities, "operations") && capabilities.operations === true,
  });
});

export const findServer = (
  home: string,
): Effect.Effect<Option.Option<ServerInfo>, ServerMismatch | ServerUnavailable | StorageError> =>
  Effect.gen(function* findRunningServer() {
    const named = yield* readServerInfo(home);

    if (Option.isNone(named) || !isRunning(named.value.pid)) {
      return Option.none();
    }

    const answer = yield* probe(named.value);

    return Option.as(answer, named.value);
  });

const routable = (operation: Operation, given: OperationInput) =>
  pipe(
    pathParams(operation.http),
    Effect.forEach((name) => {
      const value = given[name];
      const problem = Predicate.isString(value) ? pathParamProblem(name, value) : undefined;

      return problem === undefined
        ? Effect.void
        : Effect.fail(new InvalidRequest({ message: problem }));
    }),
  );

interface AttachedServer {
  readonly url: string;
  readonly pid: number;
  readonly backend: Backend;
}

export const connect = (
  options: ConnectOptions,
): Effect.Effect<Connection["Service"], never, Scope.Scope> =>
  Effect.gen(function* connectToHome() {
    const scope = yield* Effect.scope;
    const operations = availableCatalog();

    // oxlint-disable-next-line rat-stack-patterns/no-shared-pending-cache -- the books open once per connection, and every call made while they open waits on that one open.
    const embedded = yield* Effect.cached(
      Layer.buildWithScope(Books.layer({ home: options.home }), scope).pipe(
        Effect.map((context) => embeddedBackend(Context.get(context, Books))),
      ),
    );

    let server: AttachedServer | null = null;

    const route: Effect.Effect<Backend, ClientError> = Effect.gen(function* route() {
      const named = yield* readServerInfo(options.home);

      if (Option.isNone(named) || !isRunning(named.value.pid)) {
        return yield* embedded;
      }

      const { url, pid } = named.value;

      if (server?.url === url && server.pid === pid) {
        return server.backend;
      }

      const answer = yield* probe(named.value);

      if (Option.isNone(answer) || !answer.value.operations) {
        return yield* embedded;
      }

      server = { url, pid, backend: remoteBackend(url) };

      return server.backend;
    });

    const run = Effect.fnUntraced(function* runOperation(name: string, input: OperationInput) {
      if (!isOperationEnabled(name)) {
        return yield* new InvalidRequest({ message: "Purchases is frozen and unavailable." });
      }

      const operation = operations[name];

      if (operation === undefined) {
        return yield* Effect.die(`No operation ${name}`);
      }

      const given =
        inOneBook(operation) && input.book === undefined ? { ...input, book: DEFAULT_BOOK } : input;

      yield* routable(operation, given);
      const backend = yield* route;

      return yield* backend.run(name, operation, given);
    });

    return Connection.of({ operations, run });
  });
