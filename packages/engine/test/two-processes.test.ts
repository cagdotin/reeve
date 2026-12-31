import { NodeServices } from "@effect/platform-node";
import { Effect, FileSystem, Path, Schema, Stream } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";
import { expect, layer } from "@effect/vitest";
import { inTransaction, openDatabase } from "../src/db/open.ts";
import { rowReader } from "../src/db/rows.ts";

const STEPS_KEPT = 100;

const SchemaVersion = rowReader(Schema.Struct({ schema_version: Schema.Finite }));

const scratchFile = Effect.gen(function* scratchFile() {
  const files = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const folder = yield* files.makeTempDirectoryScoped({ prefix: "reeve-two-processes-" });
  return path.join(folder, "book.sqlite");
});

const run = Effect.fnUntraced(function* run(
  role: "write" | "open" | "open-new" | "undo",
  file: string,
) {
  const path = yield* Path.Path;
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const handle = yield* spawner.spawn(
    ChildProcess.make(process.execPath, [
      path.join(import.meta.dirname, "other-process.ts"),
      role,
      file,
    ]),
  );
  const [stdout, stderr, status] = yield* Effect.all(
    [
      Stream.mkString(Stream.decodeText(handle.stdout)),
      Stream.mkString(Stream.decodeText(handle.stderr)),
      handle.exitCode,
    ],
    { concurrency: "unbounded" },
  );
  expect({ role, status, stderr }).toEqual({ role, status: 0, stderr: "" });
  return Number(stdout);
}, Effect.scoped);

// oxlint-disable-next-line landmines/no-flake-masking-timeout -- Each test starts real processes that contend for one book, which outlasts the 5 s default on a loaded machine.
const PROCESSES = { timeout: 30_000 };

layer(NodeServices.layer)("two processes on one book", (it) => {
  it.effect(
    "a write keeps its whole undo step while other processes open the book",
    () =>
      Effect.gen(function* keepsWholeSteps() {
        const file = yield* scratchFile;
        openDatabase(file).close();
        const [incomplete, ...failedOpens] = yield* Effect.all(
          [run("write", file), run("open", file), run("open", file)],
          { concurrency: "unbounded" },
        );
        expect({ incomplete, failedOpens }).toEqual({ incomplete: 0, failedOpens: [0, 0] });
      }),
    PROCESSES,
  );

  it.effect(
    "undos at once never reverse one step twice",
    () =>
      Effect.gen(function* reversesEachStepOnce() {
        const file = yield* scratchFile;
        const { client, close } = openDatabase(file);
        for (let n = 0; n < STEPS_KEPT; n += 1) {
          inTransaction(client, () => {
            client.prepare("INSERT INTO tags (id, tag) VALUES (?, ?)").run(`t${n}`, `t${n}`);
          });
        }
        const undone = yield* Effect.all(
          Array.from({ length: 3 }, () => run("undo", file)),
          { concurrency: "unbounded" },
        );
        expect(undone.reduce((sum, each) => sum + each, 0)).toBe(STEPS_KEPT);
        expect(client.prepare("SELECT id FROM tags").all()).toEqual([]);
        close();
      }),
    PROCESSES,
  );

  it.effect(
    "several processes can open a new book at once",
    () =>
      Effect.gen(function* openANewBookAtOnce() {
        const file = yield* scratchFile;
        const failed = yield* Effect.all(
          Array.from({ length: 3 }, () => run("open-new", file)),
          { concurrency: "unbounded" },
        );
        expect(failed).toEqual([0, 0, 0]);
      }),
    PROCESSES,
  );

  it.effect("opening a book that is up to date leaves its schema alone", () =>
    Effect.gen(function* leavesTheSchemaAlone() {
      const file = yield* scratchFile;
      const { client, close } = openDatabase(file);
      const version = () => SchemaVersion.one(client.prepare("PRAGMA schema_version"));
      const before = version();
      openDatabase(file).close();
      expect(version()).toEqual(before);
      client.exec("DROP TRIGGER undo_tags_insert");
      openDatabase(file).close();
      expect(
        client.prepare("SELECT name FROM sqlite_master WHERE name = 'undo_tags_insert'").all(),
      ).toHaveLength(1);
      close();
    }),
  );
});
