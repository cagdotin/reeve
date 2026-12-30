import { NodeRuntime, NodeServices } from "@effect/platform-node";
import { Effect, Path, Schema, Stream } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

const Entry = Schema.fromJsonString(
  Schema.Struct({
    directive: Schema.String,
    kind: Schema.String,
    reason: Schema.optional(Schema.String),
  }),
);

const Report = Schema.fromJsonString(
  Schema.Struct({
    diagnostics: Schema.Array(
      Schema.Struct({
        code: Schema.String,
        filename: Schema.String,
        labels: Schema.Array(Schema.Struct({ span: Schema.Struct({ line: Schema.Number }) })),
        message: Schema.String,
      }),
    ),
  }),
);

const decodeEntry = Schema.decodeUnknownEffect(Entry);

const decodeReport = Schema.decodeUnknownEffect(Report);

const ledger = Effect.gen(function* ledger() {
  const path = yield* Path.Path;
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const root = path.resolve(import.meta.dirname, "..");

  const stdout = yield* Effect.scoped(
    Effect.gen(function* lint() {
      const handle = yield* spawner.spawn(
        ChildProcess.make(
          process.execPath,
          [
            "node_modules/oxlint/bin/oxlint",
            "-c",
            "tools/oxlint/fence/oxlint-debt-ledger.config.ts",
            "--format",
            "json",
            "apps",
            "packages",
            "scripts",
            "tools",
          ],
          { cwd: root },
        ),
      );

      const [text] = yield* Effect.all(
        [
          Stream.mkString(Stream.decodeText(handle.stdout)),
          Stream.mkString(Stream.decodeText(handle.stderr)),
          handle.exitCode,
        ],
        { concurrency: "unbounded" },
      );

      return text;
    }),
  );

  const report = yield* decodeReport(stdout);

  const entries = yield* Effect.all(
    report.diagnostics
      .filter((diagnostic) => diagnostic.code === "rat-stack-debt(debt-ledger)")
      .map((diagnostic) =>
        decodeEntry(diagnostic.message).pipe(
          Effect.map((entry) => ({
            ...entry,
            at: `${diagnostic.filename}:${diagnostic.labels[0]?.span.line ?? 0}`,
          })),
        ),
      ),
  );

  const counts = Map.groupBy(entries, (entry) => entry.kind);
  const unexplained = entries.filter((entry) => entry.reason === undefined);

  yield* Effect.logInfo(`Debt ledger: ${entries.length} directives`);

  for (const [kind, group] of counts) {
    yield* Effect.logInfo(`${kind}: ${group.length}`);
  }

  for (const entry of unexplained) {
    yield* Effect.logWarning(`${entry.at} ${entry.directive} has no reason after --`);
  }
});

NodeRuntime.runMain(ledger.pipe(Effect.provide(NodeServices.layer)));
