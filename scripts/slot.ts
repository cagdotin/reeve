import * as NodeServices from "@effect/platform-node/NodeServices";
import {
  Config,
  Console,
  DateTime,
  Effect,
  FileSystem,
  Option,
  Path,
  Predicate,
  Schema,
} from "effect";
import type { Reporter, TestSpecification, Vite, VitestPluginContext } from "vitest/node";

const { DatabaseSync } = process.getBuiltinModule("node:sqlite");

const ONLY_SLOT = "0";

const SQLITE_BUSY = 5;

const PRIMARY_RESULT_CODES = 256;

const LONGEST_NAME = 100;

class SlotUnavailable extends Schema.TaggedError<
  SlotUnavailable,
  { readonly brand: unique symbol }
>()("SlotUnavailable", { file: Schema.String, reason: Schema.String }) {
  override get message() {
    return `The slot for heavy commands cannot be locked: ${this.reason}. Without it, checks of several worktrees overload the machine. Fix: make \`${this.file}\` writable, or point \`XDG_CACHE_HOME\` at a folder that is.`;
  }
}

const Holder = Schema.fromJsonString(
  Schema.Struct({
    command: Schema.String,
    folder: Schema.String,
    pid: Schema.Int,
    since: Schema.String,
  }),
);

const encodeHolder = Schema.encodeEffect(Holder);

const decodeHolder = Schema.decodeEffect(Holder);

const isRunning = (pid: number) => {
  try {
    return process.kill(pid, 0);
  } catch (error) {
    return Predicate.hasProperty(error, "code") && error.code === "EPERM";
  }
};

const isBusy = (error: Error) =>
  "errcode" in error &&
  Predicate.isNumber(error.errcode) &&
  error.errcode % PRIMARY_RESULT_CODES === SQLITE_BUSY;

const lockIfFree = (file: string) => {
  const lock = new DatabaseSync(file, { timeout: 0 });
  try {
    lock.exec("BEGIN EXCLUSIVE");
    return Option.some(lock);
  } catch (error) {
    lock.close();
    if (error instanceof Error && isBusy(error)) {
      return Option.none();
    }
    throw error;
  }
};

const tryLock = (file: string) =>
  Effect.try({
    try: () => lockIfFree(file),
    catch: (error) =>
      new SlotUnavailable({ file, reason: error instanceof Error ? error.message : String(error) }),
  });

export const isInsideASlot = () => (process.env.REEVE_SLOT ?? "") !== "";

export interface HeldSlot {
  readonly slot: string;
  readonly release: () => void;
}

export const takeSlot = Effect.fn("Slot.take")(function* takeSlot(command: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const cache = yield* Config.String("XDG_CACHE_HOME").pipe(
    Config.withDefault(path.join(process.getBuiltinModule("node:os").homedir(), ".cache")),
  );
  const folder = path.join(cache, "reeve", "slots");
  const holderFile = path.join(folder, `${ONLY_SLOT}.holder.json`);
  const describeHolder = fs.readFileString(holderFile).pipe(
    Effect.flatMap(decodeHolder),
    Effect.map((holder) =>
      isRunning(holder.pid)
        ? `\`${holder.command}\` in ${holder.folder} holds it since ${holder.since} (pid ${holder.pid})`
        : "another command holds it",
    ),
    Effect.orElseSucceed(() => "another command holds it"),
  );
  yield* fs.makeDirectory(folder, { recursive: true });
  let told = "";
  while (true) {
    const lock = yield* tryLock(path.join(folder, `${ONLY_SLOT}.lock`));
    if (Option.isSome(lock)) {
      const holder = yield* encodeHolder({
        command: command.length > LONGEST_NAME ? `${command.slice(0, LONGEST_NAME)}…` : command,
        folder: path.basename(process.cwd()),
        pid: process.pid,
        since: DateTime.toDate(yield* DateTime.now).toLocaleTimeString("en-GB"),
      }).pipe(Effect.orDie);
      yield* fs.writeFileString(holderFile, holder);
      if (told !== "") {
        yield* Console.error("The slot is free: starting.");
      }
      return {
        slot: ONLY_SLOT,
        release: () => {
          process.getBuiltinModule("node:fs").rmSync(holderFile, { force: true });
          lock.value.close();
        },
      } satisfies HeldSlot;
    }
    const holder = yield* describeHolder;
    if (holder !== told) {
      told = holder;
      yield* Console.error(
        `Waiting, not stuck: one heavy command runs at a time on this machine, and ${holder}. This one starts by itself.`,
      );
    }
    yield* Effect.sleep("500 millis");
  }
});

const take = (command: string) => takeSlot(command).pipe(Effect.provide(NodeServices.layer));

const commandLine = (program: string) => [program, ...process.argv.slice(2)].join(" ");

const keptUntilExit: HeldSlot[] = [];

const keepSlotUntilExit = Effect.gen(function* keepSlotUntilExit() {
  const held = yield* take(commandLine("oxlint"));
  keptUntilExit.push(held);
  process.env.REEVE_SLOT = held.slot;
});

export const holdSlotWhileOxlintRuns = () => Effect.runPromise(keepSlotUntilExit);

const slotPerTestRun = (): Reporter => {
  let runs = 0;
  let taking: Promise<HeldSlot> | undefined;
  const shareWith = Effect.fnUntraced(function* shareWith(taken: Promise<HeldSlot>) {
    const { slot } = yield* Effect.promise(() => taken);
    process.env.REEVE_SLOT = slot;
  });
  const releaseAfterLastRun = Effect.gen(function* releaseAfterLastRun() {
    if (runs === 0 && taking !== undefined) {
      const taken = taking;
      taking = undefined;
      const { release } = yield* Effect.promise(() => taken);
      delete process.env.REEVE_SLOT;
      release();
    }
  });
  return {
    onTestRunStart: (specifications: readonly TestSpecification[]) => {
      runs += 1;
      if (specifications.length === 0) {
        return Promise.resolve();
      }
      taking ??= Effect.runPromise(take(commandLine("vitest")));
      return Effect.runPromise(shareWith(taking));
    },
    onTestRunEnd: () => {
      runs -= 1;
      return Effect.runPromise(releaseAfterLastRun);
    },
  };
};

const insideASlotFromTheStart = isInsideASlot();

const limited = new WeakSet<VitestPluginContext["vitest"]["config"]>();

export const oneTestRunAtATime = (): Vite.Plugin => ({
  name: "reeve:one-test-run-at-a-time",
  configureVitest({ vitest }) {
    if (!insideASlotFromTheStart && !limited.has(vitest.config)) {
      limited.add(vitest.config);
      vitest.config.reporters.push(slotPerTestRun());
    }
  },
});
