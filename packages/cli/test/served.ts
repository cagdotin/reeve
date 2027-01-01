import { NodeHttpClient, NodeServices } from "@effect/platform-node";
import { startServer } from "@reeve/server";
import { Context, Effect, FileSystem, Layer, Schema } from "effect";
import { HttpClient, HttpClientRequest } from "effect/http";
import type { HttpMethod } from "effect/http";

const makeServed = Effect.gen(function* makeServed() {
  const fs = yield* FileSystem.FileSystem;
  const http = yield* HttpClient.HttpClient;
  const home = yield* fs.makeTempDirectoryScoped({ prefix: "reeve-served-" });
  const server = yield* Effect.acquireRelease(
    Effect.promise(() => startServer({ home, port: 0 })),
    (started) => Effect.promise(() => started.close()),
  );

  const send = (
    method: HttpMethod.HttpMethod,
    path: string,
    options: {
      readonly body?: Schema.JsonObject;
      readonly headers?: Readonly<Record<string, string>>;
    } = {},
  ) => {
    const request = HttpClientRequest.make(method)(`${server.url}${path}`, {
      headers: options.headers,
    });
    return http.execute(
      options.body === undefined
        ? request
        : HttpClientRequest.bodyJsonUnsafe(request, options.body),
    );
  };
  return { home, send };
});

export class Served extends Context.Service<Served, Effect.Success<typeof makeServed>>()(
  "@reeve/cli/test/served",
) {
  static readonly layer = Layer.effect(Served, makeServed).pipe(
    Layer.provideMerge(NodeServices.layer),
    Layer.provide(NodeHttpClient.layerNodeHttp),
  );
}

export const FailureBody = Schema.Struct({ _tag: Schema.String, message: Schema.String });

export const RpcAnswer = Schema.Struct({
  result: Schema.optionalKey(
    Schema.Struct({
      instructions: Schema.optionalKey(Schema.String),
      tools: Schema.optionalKey(
        Schema.Array(
          Schema.Struct({
            name: Schema.String,
            annotations: Schema.optionalKey(
              Schema.Struct({ readOnlyHint: Schema.optionalKey(Schema.Boolean) }),
            ),
            inputSchema: Schema.Struct({
              additionalProperties: Schema.optionalKey(Schema.Boolean),
            }),
          }),
        ),
      ),
    }),
  ),
  error: Schema.optionalKey(Schema.Struct({ code: Schema.Int, message: Schema.String })),
});

const PROTOCOL = "2025-06-18";

const ACCEPT = { accept: "application/json, text/event-stream" };

export const mcpSession = Effect.gen(function* mcpSession() {
  const { send } = yield* Served;
  const rpc = Effect.fnUntraced(function* rpc(
    id: number,
    method: string,
    params: Schema.JsonObject,
    headers: Readonly<Record<string, string>>,
  ) {
    const response = yield* send("POST", "/mcp", {
      headers: { ...ACCEPT, ...headers },
      body: { jsonrpc: "2.0", id, method, params },
    });
    const answer = yield* Schema.decodeUnknownEffect(RpcAnswer)(yield* response.json);
    return { answer, session: response.headers["mcp-session-id"] };
  });

  const { answer: initialized, session = "" } = yield* rpc(
    0,
    "initialize",
    {
      protocolVersion: PROTOCOL,
      capabilities: {},
      clientInfo: { name: "test", version: "1" },
    },
    {},
  );
  let id = 0;
  const call = (
    method: string,
    params: Schema.JsonObject,
    headers: Readonly<Record<string, string>> = {},
  ) => {
    id += 1;
    return rpc(id, method, params, {
      ...headers,
      "mcp-session-id": session,
      "mcp-protocol-version": PROTOCOL,
    }).pipe(Effect.map(({ answer }) => answer));
  };
  return { initialized, call };
});
