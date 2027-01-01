// @effect-diagnostics-next-line nodeBuiltinImport:off -- the bundled server child reports that it listens over Node IPC, which effect/process does not carry.
import { spawn } from "node:child_process";
import { builtinModules } from "node:module";
import { NodeRuntime, NodeServices } from "@effect/platform-node";
import {
  Array as Arr,
  Clock,
  Console,
  Duration,
  Effect,
  FileSystem,
  Option,
  Path,
  Predicate,
  Schema,
} from "effect";
import { FetchHttpClient, HttpClient, HttpClientRequest } from "effect/http";
import { parseSync } from "oxc-parser";
import { CONTRACT, VERSION } from "../packages/engine/src/build.ts";
import { runCommand } from "./run-command.ts";

class CheckDesktopFailed extends Schema.TaggedError<CheckDesktopFailed>()("CheckDesktopFailed", {
  reason: Schema.String,
}) {
  override get message(): string {
    return `check-desktop: ${this.reason}`;
  }
}

const failed = (reason: string) => new CheckDesktopFailed({ reason });

const OPTIONAL = new Set(["bufferutil", "utf-8-validate"]);

const builtins = new Set(builtinModules);

const BUNDLES = new Map([
  ["main.mjs", { electron: true }],
  ["preload.cjs", { electron: true }],
  ["server.mjs", { electron: false }],
  ["cli.mjs", { electron: false }],
]);

const allowed = (specifier: string, electron: boolean) =>
  specifier.startsWith("node:") ||
  builtins.has(specifier) ||
  OPTIONAL.has(specifier) ||
  (electron && specifier === "electron");

interface AstNode {
  readonly type: string;
}

const isAstNode = (value: unknown): value is AstNode =>
  Predicate.hasProperty(value, "type") && Predicate.isString(value.type);

const child = (node: AstNode, key: string): AstNode | undefined => {
  if (!Predicate.hasProperty(node, key)) {
    return undefined;
  }
  const value = node[key];
  return isAstNode(value) ? value : undefined;
};

const stringField = (node: AstNode | undefined, key: string): string | null => {
  if (node === undefined || !Predicate.hasProperty(node, key)) {
    return null;
  }
  const value = node[key];
  return Predicate.isString(value) ? value : null;
};

const literal = (node: AstNode | undefined): string | null =>
  node?.type === "Literal" ? stringField(node, "value") : null;

const isRequire = (callee: AstNode | undefined): boolean => {
  if (callee === undefined) {
    return false;
  }
  switch (callee.type) {
    case "Identifier": {
      return /require/iu.test(stringField(callee, "name") ?? "");
    }
    case "MemberExpression": {
      return (
        isRequire(child(callee, "object")) &&
        stringField(child(callee, "property"), "name") === "resolve"
      );
    }
    case "CallExpression": {
      return isRequire(child(callee, "callee"));
    }
    case "ParenthesizedExpression": {
      return isRequire(child(callee, "expression"));
    }
    default: {
      return false;
    }
  }
};

const IMPORTS = new Set([
  "ImportDeclaration",
  "ExportAllDeclaration",
  "ExportNamedDeclaration",
  "ImportExpression",
]);

const firstArgument = (node: AstNode): AstNode | undefined => {
  if (!Predicate.hasProperty(node, "arguments") || !Arr.isArray(node.arguments)) {
    return undefined;
  }
  const [first] = node.arguments;
  return isAstNode(first) ? first : undefined;
};

const specifierOf = (node: AstNode): string | null => {
  if (IMPORTS.has(node.type)) {
    return literal(child(node, "source"));
  }
  return node.type === "CallExpression" && isRequire(child(node, "callee"))
    ? literal(firstArgument(node))
    : null;
};

const loads = (code: string, file: string) => {
  const { program, errors } = parseSync(file, code);
  const [error] = errors;
  if (error !== undefined) {
    return Effect.fail(failed(`${file} does not parse: ${error.message}`));
  }
  const found = new Set<string>();
  const pending: unknown[] = [program];
  while (pending.length > 0) {
    const value = pending.pop();
    if (Arr.isArray(value)) {
      pending.push(...value);
    } else if (isAstNode(value)) {
      const specifier = specifierOf(value);
      if (specifier !== null) {
        found.add(specifier);
      }
      const children: unknown[] = Object.values(value);
      pending.push(...children.filter(Predicate.isObject));
    }
  }
  return Effect.succeed(found);
};

const recurrence = { start: "2026-01-15", frequency: "monthly", interval: 1, count: 3 };

const MONTHLY = "Every month on the 15th";

const READY_TIMEOUT = Duration.seconds(20);

const ChildMessage = Schema.Struct({
  listening: Schema.optionalKey(Schema.String),
  message: Schema.optionalKey(Schema.String),
});

const Named = Schema.Struct({ version: Schema.String, contract: Schema.String });

const Preview = Schema.Struct({
  description: Schema.optionalKey(Schema.String),
  dates: Schema.optionalKey(Schema.Array(Schema.String)),
});

const decodeMessage = Schema.decodeUnknownOption(ChildMessage);

const BUILT = ["apps/desktop/dist", "apps/web/dist", "apps/web/dist-pi"];

const removeWhatThisRunBuilds = Effect.fn("CheckDesktop.removeWhatThisRunBuilds")(
  function* removeWhatThisRunBuilds(root: string) {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    for (const name of BUILT) {
      const folder = path.join(root, name);
      if (!(yield* fs.exists(folder))) {
        yield* Effect.addFinalizer(() =>
          fs.remove(folder, { recursive: true, force: true }).pipe(Effect.ignore),
        );
      }
    }
  },
);

const checkDesktop = Effect.gen(function* checkDesktop() {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const http = yield* HttpClient.HttpClient;
  const root = path.join(import.meta.dirname, "..");
  yield* removeWhatThisRunBuilds(root);
  const dist = path.join(root, "apps/desktop/dist");
  const webDir = path.join(root, "apps/web/dist");
  const started = yield* Clock.currentTimeMillis;
  yield* Effect.all(
    ["@reeve/web", "@reeve/desktop"].map((filter) =>
      runCommand("pnpm", ["--filter", filter, "build"], { cwd: root }).pipe(
        Effect.flatMap(({ status, stdout, stderr }) =>
          status === 0
            ? Effect.void
            : Effect.fail(failed(`${filter} does not build:\n${stdout}${stderr}`)),
        ),
      ),
    ),
    { concurrency: "unbounded" },
  );
  const strays: string[] = [];
  for (const [file, { electron }] of BUNDLES) {
    const code = yield* fs.readFileString(path.join(dist, file));
    for (const specifier of yield* loads(code, file)) {
      if (!allowed(specifier, electron)) {
        strays.push(`${file} loads "${specifier}"`);
      }
    }
  }

  if (strays.length > 0) {
    return yield* failed(
      `the desktop bundle loads modules it does not include, which fail when Electron starts:\n  ${strays.join("\n  ")}\nImport them statically so tsdown bundles them (see packages/engine/src/rschedule.ts).`,
    );
  }
  const scratch = yield* fs.makeTempDirectoryScoped({ prefix: "reeve-check-desktop-" });
  const home = path.join(scratch, "home");
  for (const file of ["server.mjs", "cli.mjs"]) {
    yield* fs.copyFile(path.join(dist, file), path.join(scratch, file));
  }
  const smokeServer = Effect.gen(function* smokeServer() {
    let stderr = "";
    const server = yield* Effect.acquireRelease(
      Effect.sync(() =>
        spawn(process.execPath, [path.join(scratch, "server.mjs")], {
          cwd: scratch,
          env: { ...process.env, REEVE_HOME: home, REEVE_PORT: "0", REEVE_WEB_DIR: webDir },
          stdio: ["ignore", "inherit", "pipe", "ipc"],
        }),
      ),
      (spawned) =>
        Effect.sync(() => {
          if (spawned.exitCode === null) {
            spawned.kill("SIGKILL");
          }
        }),
    );
    server.stderr?.on("data", (chunk: Uint8Array) => {
      stderr += new TextDecoder().decode(chunk);
    });
    const exited = Effect.callback<number | null>((resume) => {
      if (server.exitCode !== null) {
        resume(Effect.succeed(server.exitCode));
        return;
      }
      server.once("exit", (code) => {
        resume(Effect.succeed(code));
      });
    });

    const listening = Effect.callback<string, CheckDesktopFailed>((resume) => {
      server.once("message", (message) => {
        const answer = Option.getOrUndefined(decodeMessage(message));
        resume(
          answer?.listening === undefined
            ? Effect.fail(failed(`the bundled server failed: ${answer?.message ?? "no message"}`))
            : Effect.succeed(answer.listening),
        );
      });
      server.once("exit", (code) => {
        resume(Effect.fail(failed(`the bundled server exited (${code}) before it listened`)));
      });
    });

    const url = yield* listening.pipe(
      Effect.timeoutOrElse({
        duration: READY_TIMEOUT,
        orElse: () => Effect.fail(failed("the bundled server did not listen within 20 s")),
      }),
    );
    const index = yield* http.get(new URL("/", url).href);
    const page = yield* index.text;
    if (index.status !== 200 || !page.includes('<div id="root">')) {
      return yield* failed(`GET / did not serve the web app (${index.status})\n${stderr}`);
    }
    const health = yield* http.get(new URL("/api/health", url).href);
    const named = yield* health.json.pipe(Effect.flatMap(Schema.decodeUnknownEffect(Named)));
    if (named.version !== VERSION || named.contract !== CONTRACT) {
      return yield* failed(
        `the bundled server names ${JSON.stringify(named)}, and its sources are ${VERSION} with the contract ${CONTRACT}. Set REEVE_BUILD and REEVE_CONTRACT in apps/desktop/tsdown.config.ts.`,
      );
    }
    const preview = yield* HttpClientRequest.post(
      new URL("/api/books/~/schedules/preview-recurrence", url).href,
    ).pipe(HttpClientRequest.bodyJsonUnsafe(recurrence), http.execute);
    const body = yield* preview.json.pipe(Effect.flatMap(Schema.decodeUnknownEffect(Preview)));
    if (preview.status !== 200 || body.description !== MONTHLY || body.dates?.length !== 3) {
      return yield* failed(
        `the bundled server failed: preview_recurrence answered ${preview.status} ${JSON.stringify(body)}\n${stderr}`,
      );
    }
    server.kill("SIGTERM");
    return yield* (yield* exited) === 0
      ? Effect.void
      : failed(`the bundled server did not close cleanly\n${stderr}`);
  });
  yield* Effect.scoped(smokeServer);
  const named = yield* runCommand(process.execPath, [path.join(scratch, "cli.mjs"), "--version"], {
    cwd: scratch,
    env: { REEVE_HOME: home },
    extendEnv: true,
  });
  if (!named.stdout.includes(VERSION)) {
    return yield* failed(
      `the bundled CLI calls itself ${named.stdout.trim()}, and its sources are ${VERSION}. Set REEVE_BUILD in apps/desktop/tsdown.config.ts.`,
    );
  }
  const cli = yield* runCommand(
    process.execPath,
    [
      path.join(scratch, "cli.mjs"),
      "schedules",
      "preview",
      "--start",
      recurrence.start,
      "--frequency",
      "monthly",
      "--json",
    ],
    { cwd: scratch, env: { REEVE_HOME: home }, extendEnv: true },
  );
  if (cli.status !== 0 || !cli.stdout.includes(MONTHLY)) {
    return yield* failed(`the bundled CLI failed: printed ${cli.stdout}${cli.stderr}`);
  }
  const finished = yield* Clock.currentTimeMillis;
  return yield* Console.log(
    `check-desktop: bundles load only builtins; server and CLI start (${finished - started} ms)`,
  );
});

NodeRuntime.runMain(
  checkDesktop.pipe(
    Effect.scoped,
    Effect.catchTag("CheckDesktopFailed", (failure) =>
      Console.error(failure.message).pipe(
        Effect.andThen(
          Effect.sync(() => {
            process.exitCode = 1;
          }),
        ),
      ),
    ),
    Effect.provide([NodeServices.layer, FetchHttpClient.layer]),
  ),
);
