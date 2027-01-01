// @effect-diagnostics nodeBuiltinImport:off -- The home's files are read and written synchronously beside node:sqlite book transactions.
import { BookNotFound, ServerInfo, StorageError } from "@reeve/contract";
import { Effect, Option, Predicate, Schema } from "effect";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import nodePath from "node:path";

export const defaultHome = (env: NodeJS.ProcessEnv, homedir: string): string =>
  env.REEVE_HOME ?? `${env.XDG_CONFIG_HOME ?? `${homedir}/.config`}/reeve`;

export const booksDir = (home: string) => nodePath.join(home, "books");

export const isBookId = (id: string) =>
  id !== "" && id !== "." && id !== ".." && nodePath.basename(id) === id && !id.includes("\0");

export const bookFile = (home: string, id: string) => {
  if (!isBookId(id)) {
    throw new BookNotFound({ book: id });
  }
  return nodePath.join(booksDir(home), `${id}.sqlite`);
};

export const hasBook = (home: string, id: string) => isBookId(id) && existsSync(bookFile(home, id));

export const receiptsDir = (home: string, id: string) => nodePath.join(home, "receipts", id);

export const PHOTO_TRASH = ".trash";

export const photoTrashDir = (receipts: string) => nodePath.join(receipts, PHOTO_TRASH);

export const backupsDir = (home: string, id: string) => nodePath.join(home, "backups", id);

export const backedUpIds = (home: string): string[] =>
  existsSync(nodePath.join(home, "backups")) ? readdirSync(nodePath.join(home, "backups")) : [];

export const homeOfBook = (file: string) => nodePath.dirname(nodePath.dirname(file));

export const writeFileAtomic = (file: string, content: string, mode?: number) => {
  // @effect-diagnostics-next-line cryptoRandomUUID:off -- Ids and temp names are drawn synchronously inside a node:sqlite transaction, outside any Effect.
  const temp = `${file}.${crypto.randomUUID()}.tmp`;
  writeFileSync(temp, content, { mode });
  renameSync(temp, file);
};

const HomeConfigSchema = Schema.Struct({ defaultBook: Schema.optionalKey(Schema.String) });

type HomeConfig = typeof HomeConfigSchema.Type;

const decodeHomeConfig = Schema.decodeSync(Schema.fromJsonString(HomeConfigSchema));

export const readHomeConfig = (home: string): HomeConfig => {
  try {
    return decodeHomeConfig(readFileSync(nodePath.join(home, "config.json"), "utf-8"));
  } catch {
    return {};
  }
};

export const writeHomeConfig = (home: string, config: HomeConfig) => {
  mkdirSync(home, { recursive: true });
  writeFileAtomic(nodePath.join(home, "config.json"), `${JSON.stringify(config, null, 2)}\n`);
};

export const bookIds = (home: string): string[] =>
  existsSync(booksDir(home))
    ? readdirSync(booksDir(home))
        .filter((name) => name.endsWith(".sqlite"))
        .map((name) => name.slice(0, -".sqlite".length))
        .filter(isBookId)
        .toSorted()
    : [];

export const removeBookFiles = (home: string, id: string) => {
  const file = bookFile(home, id);
  rmSync(receiptsDir(home, id), { recursive: true, force: true });
  for (const suffix of ["", "-wal", "-shm", "-opened", "-opened.lock"]) {
    rmSync(`${file}${suffix}`, { force: true });
  }
};

export const isRunning = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return Predicate.hasProperty(error, "code") && error.code === "EPERM";
  }
};

const serverFile = (home: string) => nodePath.join(home, "server.json");

const fail = (message: string) => (cause: unknown) => new StorageError({ message, cause });

const decodeServerInfo = Schema.decodeEffect(Schema.fromJsonString(ServerInfo));

export const readServerInfo = (
  home: string,
): Effect.Effect<Option.Option<ServerInfo>, StorageError> => {
  const file = serverFile(home);
  const failed = fail(`Could not read ${file}`);
  return Effect.try({
    try: () => (existsSync(file) ? Option.some(readFileSync(file, "utf-8")) : Option.none()),
    catch: failed,
  }).pipe(
    Effect.flatMap(
      Option.match({
        onNone: () => Effect.succeedNone,
        onSome: (text) => decodeServerInfo(text).pipe(Effect.asSome, Effect.mapError(failed)),
      }),
    ),
  );
};

export const writeServerInfo = (
  home: string,
  info: ServerInfo,
): Effect.Effect<void, StorageError> =>
  Effect.try({
    try: () => {
      mkdirSync(home, { recursive: true });
      writeFileAtomic(serverFile(home), `${JSON.stringify(info, null, 2)}\n`);
    },
    catch: fail(`Could not write ${serverFile(home)}`),
  });

export const removeServerInfo: (
  home: string,
  info: ServerInfo,
) => Effect.Effect<void, StorageError> = Effect.fn("Home.removeServerInfo")(
  function* removeServerInfo(home, info) {
    const named = yield* readServerInfo(home).pipe(Effect.orElseSucceed(Option.none));
    if (Option.isNone(named) || named.value.url !== info.url || named.value.pid !== info.pid) {
      return;
    }
    yield* Effect.try({
      try: () => {
        rmSync(serverFile(home), { force: true });
      },
      catch: fail(`Could not remove ${serverFile(home)}`),
    });
  },
);
