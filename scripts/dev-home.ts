import { Console, Effect, FileSystem, Option, Path, Schema } from "effect";
import { DatabaseSync } from "node:sqlite";
import { usualHome } from "../packages/engine/src/checkout.ts";
import { writeCheckedCopy } from "../packages/engine/src/db/copy.ts";
import { isRunning, readServerInfo } from "../packages/engine/src/home.ts";

class NotCopied extends Schema.TaggedError<NotCopied>()("NotCopied", {
  file: Schema.String,
  reason: Schema.String,
}) {
  override get message(): string {
    return `${this.file} was not copied: ${this.reason}`;
  }
}

export const realHome = usualHome(process.env);

export const chosenHome = process.env.REEVE_HOME;

export const devHome = `${realHome}-dev`;

const copyBook = (from: string, to: string) =>
  Effect.try({
    try: () => {
      const client = new DatabaseSync(from, { readOnly: true });
      try {
        writeCheckedCopy(client, to);
      } finally {
        client.close();
      }
    },
    catch: (cause) => new NotCopied({ file: from, reason: String(cause) }),
  });

const booksIn = Effect.fnUntraced(function* booksIn(home: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const folder = path.join(home, "books");
  return (yield* fs.exists(folder))
    ? (yield* fs.readDirectory(folder)).filter((name) => name.endsWith(".sqlite"))
    : [];
});

export const copyBooks = Effect.fn("DevHome.copyBooks")(function* copyBooks(
  from: string,
  to: string,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const running = yield* readServerInfo(to).pipe(
    Effect.map(Option.filter(({ pid }) => isRunning(pid))),
  );
  if (Option.isSome(running)) {
    return yield* new NotCopied({
      file: from,
      reason: `the reeve server at ${running.value.url} uses ${to}. Stop it and try again`,
    });
  }
  const names = yield* booksIn(from);
  yield* fs.makeDirectory(to, { recursive: true });
  const staged = yield* fs.makeTempDirectoryScoped({ directory: to, prefix: "copying-" });
  yield* Effect.all(
    names.map((name) => copyBook(path.join(from, "books", name), path.join(staged, name))),
  );
  const books = path.join(to, "books");
  yield* fs.remove(books, { recursive: true, force: true });
  yield* fs.makeDirectory(books);
  yield* Effect.all(
    names.map((name) => fs.rename(path.join(staged, name), path.join(books, name))),
  );
  const config = path.join(from, "config.json");
  if (yield* fs.exists(config)) {
    yield* fs.copyFile(config, path.join(to, "config.json"));
  }
  return yield* Console.log(
    `${to}: a copy of ${names.length} books from ${from}, without bank credentials and receipt photos`,
  );
}, Effect.scoped);

export const fillOnce = Effect.fn("DevHome.fillOnce")(function* fillOnce(from: string, to: string) {
  const [has, offered] = yield* Effect.all([booksIn(to), booksIn(from)]);
  if (has.length === 0 && offered.length > 0) {
    yield* copyBooks(from, to);
  }
});
