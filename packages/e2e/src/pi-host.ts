import { NodeHttpServer, NodeServices } from "@effect/platform-node";
import { Effect, FileSystem, Layer } from "effect";
import {
  FetchHttpClient,
  HttpBody,
  HttpClient,
  HttpClientRequest,
  HttpMethod,
  HttpRouter,
  HttpServerRequest,
  HttpServerResponse,
} from "effect/http";
// @effect-diagnostics-next-line nodeBuiltinImport:off -- NodeHttpServer takes the Node server the host listens on.
import { createServer } from "node:http";
import { stripTypeScriptTypes } from "node:module";
// @effect-diagnostics-next-line nodeBuiltinImport:off -- The routes join file names while they are defined, outside an Effect.
import path from "node:path";

const WEB = "/x/cagin.reeve/web/";

const API = "/x/cagin.reeve/api/";

const PAGE = "/_chord/web/";

const SIGNED_IN = "Bearer pi-token";

const contentSecurity = (origin: string) =>
  [
    "default-src 'none'",
    `script-src ${origin}${PAGE} ${origin}${WEB} 'nonce-pi' 'wasm-unsafe-eval'`,
    "connect-src 'self'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "style-src 'self'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
  ].join("; ");

const unsigned = HttpServerResponse.text("Sign in first", { status: 401 });

const PAGE_FILES = path.join(import.meta.dirname, "../fixtures/pi-host");

const HOST_SCRIPT = path.join(import.meta.dirname, "../../../apps/web/src/testing/host-page.ts");

const filesOf = (dir: string, under: string) =>
  HttpServerRequest.HttpServerRequest.pipe(
    Effect.flatMap(({ url }) => HttpServerResponse.file(path.join(dir, url.slice(under.length)))),
  );

const hostScript = FileSystem.FileSystem.use((fs) => fs.readFileString(HOST_SCRIPT)).pipe(
  Effect.map((source) =>
    HttpServerResponse.text(stripTypeScriptTypes(source), { contentType: "text/javascript" }),
  ),
);

const passOnTo = Effect.fnUntraced(function* passOnTo(reeve: string) {
  const request = yield* HttpServerRequest.HttpServerRequest;
  if (request.headers.authorization !== SIGNED_IN) {
    return unsigned;
  }
  const client = yield* HttpClient.HttpClient;
  const answer = yield* client.execute(
    HttpClientRequest.make(HttpMethod.isHttpMethod(request.method) ? request.method : "GET")(
      `${reeve}/api/${request.url.slice(API.length)}`,
      request.method === "GET"
        ? {}
        : { body: HttpBody.text(yield* request.text, request.headers["content-type"]) },
    ),
  );
  return HttpServerResponse.stream(answer.stream, {
    status: answer.status,
    contentType: answer.headers["content-type"] ?? "text/plain",
  });
});

const secured = HttpRouter.middleware(
  (answer) =>
    Effect.gen(function* secure() {
      const { headers } = yield* HttpServerRequest.HttpServerRequest;
      const response = yield* answer;
      return HttpServerResponse.setHeader(
        response,
        "content-security-policy",
        contentSecurity(`http://${headers.host}`),
      );
    }),
  { global: true },
);

const page = HttpServerResponse.file(path.join(PAGE_FILES, "index.html"));

export const piHost = (reeve: string, webDir: string) =>
  HttpRouter.serve(
    Layer.mergeAll(
      HttpRouter.add("GET", `${WEB}*`, filesOf(webDir, WEB)),
      HttpRouter.add("GET", `${PAGE}host.js`, hostScript),
      HttpRouter.add("GET", `${PAGE}*`, filesOf(PAGE_FILES, PAGE)),
      HttpRouter.add("*", `${API}*`, passOnTo(reeve)),
      HttpRouter.add("GET", "/reeve", page),
      secured,
    ),
    { disableLogger: true, disableListenLog: true },
  ).pipe(
    Layer.provide([NodeServices.layer, FetchHttpClient.layer]),
    Layer.provideMerge(
      NodeHttpServer.layer(createServer, {
        host: "127.0.0.1",
        port: 0,
        gracefulShutdownTimeout: "50 millis",
      }),
    ),
  );
