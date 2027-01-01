import { NodeServices } from "@effect/platform-node";
import { expect, layer } from "@effect/vitest";
import { Effect, FileSystem, Path } from "effect";
import { DatabaseSync } from "node:sqlite";
import { copyBooks, fillOnce } from "../../../scripts/dev-home.ts";

const writeBook = (file: string, name: string) => {
  const client = new DatabaseSync(file);
  client.exec("PRAGMA journal_mode = WAL; CREATE TABLE IF NOT EXISTS settings (name TEXT)");
  client.prepare("INSERT INTO settings VALUES (?)").run(name);
  client.close();
};

const namesIn = (file: string) => {
  const client = new DatabaseSync(file, { readOnly: true });
  const names = client.prepare("SELECT name FROM settings").all();
  client.close();
  return names.map(({ name }) => name);
};

const homes = Effect.gen(function* homes() {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const folder = yield* fs.makeTempDirectoryScoped({ prefix: "reeve-dev-home-" });
  const [real, dev] = [path.join(folder, "reeve"), path.join(folder, "reeve-dev")];
  yield* fs.makeDirectory(path.join(real, "books"), { recursive: true });
  yield* fs.makeDirectory(path.join(real, "bank"));
  yield* fs.writeFileString(path.join(real, "bank/key.pem"), "secret");
  const book = (home: string) => path.join(home, "books/mine.sqlite");
  writeBook(book(real), "first");
  return { fs, path, real, dev, book };
});

layer(NodeServices.layer)("the development home", (it) => {
  it.effect("starts as a copy of the real books without the bank's key, and is filled once", () =>
    Effect.gen(function* startsAsACopy() {
      const { fs, path, real, dev, book } = yield* homes;
      yield* fillOnce(real, dev);
      expect(namesIn(book(dev))).toEqual(["first"]);
      expect(yield* fs.exists(path.join(dev, "bank"))).toBe(false);
      writeBook(book(dev), "mine");
      yield* fillOnce(real, dev);
      expect(namesIn(book(dev))).toEqual(["first", "mine"]);
      expect(namesIn(book(real))).toEqual(["first"]);
    }),
  );

  it.effect("is replaced by a new copy when asked, unless a server uses it", () =>
    Effect.gen(function* isReplaced() {
      const { fs, path, real, dev, book } = yield* homes;
      yield* fillOnce(real, dev);
      writeBook(book(real), "second");
      const named = path.join(dev, "server.json");
      yield* fs.writeFileString(
        named,
        JSON.stringify({ url: "http://127.0.0.1:1", pid: process.pid, version: "1" }),
      );
      const { message } = yield* Effect.flip(copyBooks(real, dev));
      expect(message).toContain("Stop it");
      expect(namesIn(book(dev))).toEqual(["first"]);
      yield* fs.remove(named);
      yield* copyBooks(real, dev);
      expect(namesIn(book(dev))).toEqual(["first", "second"]);
    }),
  );
});
