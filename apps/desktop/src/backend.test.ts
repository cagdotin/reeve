import { NodeServices } from "@effect/platform-node";
import { assert, expect, layer } from "@effect/vitest";
import { findServer } from "@reeve/client";
import { writeServerInfo } from "@reeve/engine";
import { Deferred, Duration, Effect, FileSystem, Predicate, Queue, Schema } from "effect";
import { FetchHttpClient, HttpClient } from "effect/http";
// @effect-diagnostics-next-line nodeBuiltinImport:off -- the server the app did not start is a real process the test freezes with signals.
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { runBackend } from "./backend.ts";
import type { Problem } from "./backend.ts";

type Told =
  | { readonly kind: "server"; readonly url: string }
  | {
      readonly kind: "problem";
      readonly problem: Problem;
      readonly answer: (retry: boolean) => Effect.Effect<boolean>;
    };

const LISTENING_CHILD = fileURLToPath(new URL("listening-child.ts", import.meta.url));

const decodePid = Schema.decodeUnknownEffect(Schema.Struct({ pid: Schema.Int }));

const decodeListening = Schema.decodeUnknownEffect(Schema.Struct({ listening: Schema.String }));

const scratchHome = Effect.gen(function* scratchHome() {
  const fs = yield* FileSystem.FileSystem;
  return yield* fs.makeTempDirectoryScoped({ prefix: "reeve-desktop-" });
});

const supervised = Effect.fnUntraced(function* supervised(
  home: string,
  binary: string = process.execPath,
) {
  const window = yield* Queue.unbounded<Told>();
  yield* Effect.forkScoped(
    runBackend({
      home,
      port: 0,
      webDir: home,
      binary,
      script: LISTENING_CHILD,
      patience: { every: Duration.millis(100), misses: 3 },
      stopWithin: Duration.millis(50),
      onServer: (url) => Queue.offer(window, { kind: "server", url }).pipe(Effect.asVoid),
      onProblem: Effect.fnUntraced(function* onProblem(problem) {
        const answered = yield* Deferred.make<boolean>();
        yield* Queue.offer(window, {
          kind: "problem",
          problem,
          answer: (retry) => Deferred.succeed(answered, retry),
        });
        return yield* Deferred.await(answered);
      }),
    }),
  );
  const server = Queue.take(window).pipe(
    Effect.map((told) => {
      assert(told.kind === "server", "the window shows the app");
      return told.url;
    }),
  );
  const problem = Queue.take(window).pipe(
    Effect.map((told) => {
      assert(told.kind === "problem", "the window shows a problem");
      return told;
    }),
  );
  return { server, problem };
});

const pidAt = (url: string) =>
  HttpClient.get(url).pipe(
    Effect.flatMap((response) => response.json),
    Effect.flatMap(decodePid),
    Effect.map(({ pid }) => pid),
    Effect.provide(FetchHttpClient.layer),
  );

const listeningServer = (version: string) =>
  Effect.acquireRelease(
    Effect.sync(() =>
      spawn(process.execPath, [LISTENING_CHILD], {
        env: { ...process.env, REEVE_PORT: "0", REEVE_TEST_VERSION: version },
        stdio: ["ignore", "inherit", "inherit", "ipc"],
      }),
    ),
    (child) => Effect.sync(() => child.kill("SIGKILL")),
  ).pipe(
    Effect.flatMap((child) =>
      Effect.callback<unknown>((resume) => {
        child.once("message", (message) => {
          resume(Effect.succeed(message));
        });
      }).pipe(
        Effect.flatMap(decodeListening),
        Effect.map(({ listening }) => ({ child, url: listening, pid: child.pid ?? 0 })),
      ),
    ),
  );

const attachableServer = Effect.fnUntraced(function* attachableServer(home: string) {
  const other = yield* listeningServer("another version");
  yield* writeServerInfo(home, { url: other.url, pid: other.pid, version: "another version" });
  const mismatch = yield* Effect.flip(findServer(home));
  assert(Predicate.isTagged(mismatch, "ServerMismatch"), "the client names the version it expects");
  const server = yield* listeningServer(mismatch.expected);
  yield* writeServerInfo(home, { url: server.url, pid: server.pid, version: mismatch.expected });
  return server;
});

layer(NodeServices.layer, { excludeTestServices: true })("the desktop app's server", (it) => {
  it.effect("says why there is no server when the child cannot be spawned", () =>
    Effect.gen(function* unspawnable() {
      const window = yield* supervised(yield* scratchHome, "/nowhere/reeve");
      const { problem } = yield* window.problem;
      expect(problem.title).toBe("The reeve server cannot be started");
      expect(problem.detail).toContain("spawn /nowhere/reeve ENOENT");
    }),
  );

  it.effect("says that its server does not answer, and shows the app again once it does", () =>
    Effect.gen(function* frozenThenAnswers() {
      const window = yield* supervised(yield* scratchHome);
      const url = yield* window.server;
      const pid = yield* pidAt(url);
      process.kill(pid, "SIGSTOP");
      const { problem } = yield* window.problem;
      expect(problem.title).toBe("The reeve server does not answer");
      process.kill(pid, "SIGCONT");
      expect(yield* window.server).toBe(url);
      expect(yield* pidAt(url), "the server was left alone").toBe(pid);
    }),
  );

  it.effect("replaces a hung server of its own when the person asks", () =>
    Effect.gen(function* hungThenReplaced() {
      const window = yield* supervised(yield* scratchHome);
      const url = yield* window.server;
      const pid = yield* pidAt(url);
      process.kill(pid, "SIGSTOP");
      const { problem, answer } = yield* window.problem;
      expect(problem.retry).toBe("Restart Server");
      yield* answer(true);
      expect(yield* window.server, "the window keeps its origin").toBe(url);
      expect(yield* pidAt(url)).not.toBe(pid);
    }),
  );

  it.effect("only tells about a hung server it did not start", () =>
    Effect.gen(function* hungAndNotOurs() {
      const home = yield* scratchHome;
      const { child, url, pid } = yield* attachableServer(home);
      yield* Effect.scoped(
        Effect.gen(function* attachedApp() {
          const window = yield* supervised(home);
          expect(yield* window.server).toBe(url);
          child.kill("SIGSTOP");
          const { problem } = yield* window.problem;
          expect(problem.retry, "the app offers no restart").toBeNull();
          expect(problem.detail).toContain(`pid ${pid}`);
        }),
      );
      child.kill("SIGCONT");
      expect(yield* pidAt(url), "the server outlives the app").toBe(pid);
    }),
  );
});
