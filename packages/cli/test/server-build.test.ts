import { NodeServices } from "@effect/platform-node";
import { connect } from "@reeve/client";
import { VERSION } from "@reeve/engine";
import { startServer } from "@reeve/server";
import { expect, layer } from "@effect/vitest";
import { Effect, FileSystem, Path, Predicate, Schema } from "effect";
// @effect-diagnostics-next-line nodeBuiltinImport:off -- a server of another build is a bare HTTP server that answers /api/health.
import { createServer } from "node:http";

const Named = Schema.fromJsonString(Schema.Struct({ url: Schema.String, version: Schema.String }));

const ANOTHER_BUILD = "0.0.0";

const otherBuild = Effect.acquireRelease(
  Effect.callback<ReturnType<typeof createServer>>((resume) => {
    const server = createServer((_request, response) => {
      response.setHeader("content-type", "application/json");
      response.end(
        JSON.stringify({
          version: ANOTHER_BUILD,
          capabilities: { operations: true, mcp: true, openapi: true },
        }),
      );
    });
    server.listen(0, "127.0.0.1", () => {
      resume(Effect.succeed(server));
    });
  }),
  (server) =>
    Effect.sync(() => {
      server.closeAllConnections();
      server.close();
    }),
);

layer(NodeServices.layer)("the build a client and a server name", (it) => {
  it.effect("is this build's own in server.json", () =>
    Effect.gen(function* isInServerJson() {
      const files = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const home = yield* files.makeTempDirectoryScoped({ prefix: "reeve-build-" });
      yield* Effect.acquireRelease(
        Effect.promise(() => startServer({ home, port: 0 })),
        (started) => Effect.promise(() => started.close()),
      );
      const named = yield* Schema.decodeEffect(Named)(
        yield* files.readFileString(path.join(home, "server.json")),
      );
      expect(named.version).toBe(VERSION);
      expect(named.version).not.toBe("0.0.0");
    }),
  );

  it.effect("stops a client from using a server of another build", () =>
    Effect.gen(function* stopsAClient() {
      const files = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const home = yield* files.makeTempDirectoryScoped({ prefix: "reeve-build-" });
      const address = (yield* otherBuild).address();
      const port = Predicate.isObject(address) ? address.port : 0;
      yield* files.writeFileString(
        path.join(home, "server.json"),
        JSON.stringify({
          url: `http://127.0.0.1:${port}`,
          pid: process.pid,
          version: ANOTHER_BUILD,
        }),
      );
      const { run } = yield* connect({ home });
      const refused = yield* run("list_books", {}).pipe(Effect.asVoid, Effect.flip);
      expect(refused.message).toContain(ANOTHER_BUILD);
      expect(refused.message).toContain(VERSION);
    }),
  );
});
