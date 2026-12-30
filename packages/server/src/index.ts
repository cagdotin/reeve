// @effect-diagnostics asyncFunction:off -- startServer is the Promise API the desktop app, the CLI, the e2e fixtures and the landing screenshots start a server with.
import { NodeHttpServer, NodeServices } from "@effect/platform-node";
import { InvalidRequest, RouteNotFound, wireError } from "@reeve/contract";
import { makeApi, Validation, VERSION } from "@reeve/contract/api";
import { availableCatalog } from "@reeve/contract/catalog";
import { FEATURES } from "@reeve/contract/features";
import { bankAutoSync, Books, removeServerInfo, writeServerInfo } from "@reeve/engine";
import { httpLayer } from "@reeve/mcp";
import { Cause, Effect, Exit, FileSystem, Layer, Path, Predicate, Schema, Scope } from "effect";
import {
  HttpMethod,
  HttpRouter,
  HttpServerRequest,
  HttpServerResponse,
  HttpStaticServer,
} from "effect/http";
import { HttpApiBuilder, HttpApiMiddleware } from "effect/http-api";
// @effect-diagnostics-next-line nodeBuiltinImport:off -- stopping closes every open connection on the Node server itself, since event streams never end on their own.
import { createServer } from "node:http";
import { appLive } from "./app.ts";
import { claimHome } from "./home-claim.ts";
import { operationsLive } from "./operations.ts";
import { receiptPhotoRoute } from "./receipt-photos.ts";

export { HomeTaken } from "./home-claim.ts";

export interface ServerOptions {
  readonly home: string;
  readonly port?: number | undefined;
  readonly webDir?: string | undefined;
}

export interface RunningServer {
  readonly url: string;
  readonly mcpUrl: string;
  readonly close: () => Promise<void>;
}

export const DEFAULT_PORT = 4620;

const LOOPBACK = "127.0.0.1";

const ValidationLive = HttpApiMiddleware.layerSchemaErrorTransform(Validation, (issue) =>
  issue.kind === "Body" || issue.kind === "ResponseHeaders"
    ? Effect.fail(issue)
    : Effect.fail(new InvalidRequest({ message: issue.cause.message })),
);

const apiLive = () => {
  const api = makeApi(availableCatalog());

  return HttpApiBuilder.layer(api, { openapiPath: "/api/openapi.json" }).pipe(
    Layer.provide([operationsLive(api), appLive(api)]),
    Layer.provide(ValidationLive),
  );
};

const encodeRouteNotFound = Schema.encodeSync(wireError(RouteNotFound));

const encodeInvalidRequest = Schema.encodeSync(wireError(InvalidRequest));

const invalidRequest = (message: string, status: number) =>
  HttpServerResponse.jsonUnsafe(encodeInvalidRequest(new InvalidRequest({ message })), { status });

const UnknownApiRoute = HttpRouter.addAll(
  [...HttpMethod.all].flatMap((method) =>
    method === "HEAD"
      ? []
      : [
          HttpRouter.route(
            method,
            "/api/*",
            HttpServerRequest.HttpServerRequest.pipe(
              Effect.map((request) =>
                HttpServerResponse.jsonUnsafe(
                  encodeRouteNotFound(
                    new RouteNotFound({ route: `${request.method} ${request.url}` }),
                  ),
                  { status: 404 },
                ),
              ),
            ),
          ),
        ],
  ),
);

const UnsupportedMediaTypeAsJson = HttpRouter.middleware(
  (httpEffect) =>
    Effect.gen(function* unsupportedMediaTypeAsJson() {
      const response = yield* httpEffect;

      if (response.status !== 415) {
        return response;
      }

      const request = yield* HttpServerRequest.HttpServerRequest;

      return invalidRequest(
        `Unsupported content type ${request.headers["content-type"] ?? "(none)"}; send application/json`,
        415,
      );
    }),
  { global: true },
);

const LOOPBACK_HOST = /^(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/u;

const LoopbackHostOnly = HttpRouter.middleware(
  (httpEffect) =>
    Effect.gen(function* loopbackHostOnly() {
      const request = yield* HttpServerRequest.HttpServerRequest;

      if (LOOPBACK_HOST.test(request.headers.host ?? "")) {
        return yield* httpEffect;
      }

      return invalidRequest("reeve only answers requests to a loopback address", 403);
    }),
  { global: true },
);

const webApp = (webDir: string | undefined) =>
  Layer.unwrap(
    Effect.gen(function* webAppIfBuilt() {
      if (webDir === undefined) {
        return Layer.empty;
      }

      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;

      const built = yield* fs
        .exists(path.join(webDir, "index.html"))
        .pipe(Effect.orElseSucceed(() => false));

      return built
        ? HttpStaticServer.layer({ root: webDir, spa: true, cacheControl: "no-cache" })
        : Layer.empty;
    }),
  );

const failure = (cause: Cause.Cause<unknown>) => {
  const error = Cause.squash(cause);

  return error instanceof Error && error.cause instanceof Error ? error.cause : error;
};

const onDisk = <A, E>(effect: Effect.Effect<A, E>) => Effect.runPromise(Effect.orDie(effect));

const portOf = (node: ReturnType<typeof createServer>): number => {
  const address = node.address();

  if (address === null || Predicate.isString(address)) {
    throw new TypeError("The server does not listen on a TCP port");
  }

  return address.port;
};

export const startServer = async (options: ServerOptions): Promise<RunningServer> => {
  const node = createServer();

  const routes = Layer.mergeAll(
    apiLive(),
    httpLayer({ path: "/mcp" }),
    FEATURES.purchases ? receiptPhotoRoute : Layer.empty,
    UnknownApiRoute,
    UnsupportedMediaTypeAsJson,
    LoopbackHostOnly,
    webApp(options.webDir),
    Layer.effectDiscard(Effect.forkScoped(bankAutoSync)),
  );

  const server = HttpRouter.serve(routes, {
    disableLogger: true,
    disableListenLog: true,
  }).pipe(
    Layer.provide(Books.layer({ home: options.home })),
    Layer.provide(NodeServices.layer),
    Layer.provide(
      NodeHttpServer.layer(() => node, { host: LOOPBACK, port: options.port ?? DEFAULT_PORT }),
    ),
  );

  const release = claimHome(options.home);
  const scope = Scope.makeUnsafe();
  const started = await Effect.runPromiseExit(Layer.buildWithScope(server, scope));

  if (Exit.isFailure(started)) {
    release();
    throw failure(started.cause);
  }

  const url = `http://${LOOPBACK}:${portOf(node)}`;
  const discovery = { url, pid: process.pid, version: VERSION };

  const stop = async () => {
    node.close();
    node.closeAllConnections();
    await Effect.runPromise(Scope.close(scope, Exit.void));
    release();
  };

  try {
    await onDisk(writeServerInfo(options.home, discovery));
  } catch (error) {
    await stop();
    throw error;
  }

  return {
    url,
    mcpUrl: `${url}/mcp`,
    close: async () => {
      await onDisk(removeServerInfo(options.home, discovery));
      await stop();
    },
  };
};
