import { Effect, Logger, Schema } from "effect";
import { TestClock } from "effect/testing";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it, vi } from "@effect/vitest";
import { isoOfMillis, nowMillis } from "../src/clock.ts";
import { migrations } from "../src/db/migrations.gen.ts";
import { rowReader } from "../src/db/rows.ts";
import { damageTable, present, reopen, scratch, sha256 } from "./helpers.ts";
import type { Scratch } from "./helpers.ts";
import { writeOlderBook } from "./older-book.ts";

const APPLIED = migrations.length - 1;

const Migrated = rowReader(Schema.Struct({ count: Schema.Finite }));

let s: Scratch;

let logged: string[];

const logs = Logger.layer([
  Logger.make(({ message }) => {
    logged.push(String(message));
  }),
]);

const inSql = <A>(file: string, use: (client: DatabaseSync) => A): A => {
  const client = new DatabaseSync(file);
  try {
    return use(client);
  } finally {
    client.close();
  }
};

const migrationsIn = (file: string) =>
  inSql(
    file,
    (client) => Migrated.one(client.prepare("SELECT count(*) AS count FROM __migrations")).count,
  );

const bookFile = (id: string) => s.path.join(s.home, "books", `${id}.sqlite`);

const photoOf = (...folders: string[]) => s.path.join(s.home, ...folders, "r1", "1-photo.jpg");

const again = Effect.suspend(() => reopen(s.home).pipe(Effect.provide(logs)));

const obstructBackups = Effect.suspend(() =>
  s.files.writeFileString(s.path.join(s.home, "backups"), "in the way"),
);

beforeEach(() =>
  Effect.gen(function* setUp() {
    logged = [];
    s = yield* scratch;
  }),
);

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("a book an older reeve wrote", () => {
  beforeEach(() =>
    Effect.gen(function* olderBook() {
      yield* s.files.makeDirectory(s.path.join(s.home, "books"));
      writeOlderBook(
        bookFile("old"),
        APPLIED,
        "INSERT INTO accounts (id, name, type, on_budget, created_at) VALUES ('giro', 'Giro', 'asset', 1, 0)",
      );
    }),
  );

  it.effect("is copied before it is migrated, and the copy can be restored", () =>
    Effect.gen(function* isCopiedFirst() {
      expect((yield* s.call("list_accounts", { book: "old" })).map(({ id }) => id)).toEqual([
        "giro",
      ]);
      const { backups } = yield* s.call("check_book", { id: "old" });
      const copy = present(backups.find((backup) => backup.kind === "before-update"));
      expect(migrationsIn(copy.path)).toBe(APPLIED);
      expect(migrationsIn(bookFile("old"))).toBe(migrations.length);
      const restored = yield* s.call("restore_book", { path: copy.path, name: "Back" });
      expect((yield* s.call("list_accounts", { book: restored.id })).map(({ id }) => id)).toEqual([
        "giro",
      ]);
    }),
  );

  it.effect("is not migrated while no copy of it can be written", () =>
    Effect.gen(function* isNotMigratedWithoutACopy() {
      yield* obstructBackups;
      const { message } = yield* s.fails("list_accounts", { book: "old" });
      expect(message).toContain("could not copy it to");
      expect(message).toContain("Nothing in the book was changed");
      expect(migrationsIn(bookFile("old"))).toBe(APPLIED);
      yield* s.files.remove(s.path.join(s.home, "backups"));
      expect(yield* s.call("list_accounts", { book: "old" })).toHaveLength(1);
    }),
  );
});

describe("a book with receipt photos an older reeve wrote", () => {
  const WITH_RECEIPTS =
    migrations.findIndex(({ sql }) => sql.includes("CREATE TABLE `receipt_photos`")) + 1;

  beforeEach(() =>
    Effect.gen(function* olderBookWithAPhoto() {
      const digest = yield* sha256(Buffer.from("photo"));
      yield* s.files.makeDirectory(s.path.join(s.home, "books"));
      writeOlderBook(
        bookFile("old"),
        WITH_RECEIPTS,
        `INSERT INTO receipts (id, date, total, created_at) VALUES ('r1', 20260101, 100, 0);
         INSERT INTO receipt_photos (id, receipt_id, position, file_name, mime_type, size, sha256, created_at)
           VALUES ('p1', 'r1', 1, '1-photo.jpg', 'image/jpeg', 5, '${digest}', 0)`,
      );
      yield* s.files.makeDirectory(s.path.dirname(photoOf("receipts", "old")), { recursive: true });
      yield* s.files.writeFileString(photoOf("receipts", "old"), "photo");
    }),
  );

  const backUpTodayWithoutThePhoto = Effect.gen(function* backUpTodayWithoutThePhoto() {
    const folder = s.path.join(s.home, "backups", "old");
    yield* s.files.makeDirectory(folder, { recursive: true });
    const taken = isoOfMillis(nowMillis()).replaceAll(":", "-");
    const copy = s.path.join(folder, `${taken}-daily.sqlite`);
    yield* s.files.copyFile(bookFile("old"), copy);
    inSql(copy, (client) => {
      client.exec("DELETE FROM receipt_photos");
    });
  });

  const copyBeforeUpdate = Effect.gen(function* copyBeforeUpdate() {
    const { backups } = yield* s.call("check_book", { id: "old" });
    return present(backups.find(({ kind }) => kind === "before-update")).path;
  });

  it.effect("is copied with them before it is migrated", () =>
    Effect.gen(function* isCopiedWithThem() {
      yield* s.call("list_accounts", { book: "old" });
      expect(migrationsIn(yield* copyBeforeUpdate)).toBe(WITH_RECEIPTS);
      const restored = yield* s.call("restore_book", { path: yield* copyBeforeUpdate });
      expect(restored.missingPhotos).toEqual([]);
      expect(yield* s.files.readFileString(photoOf("receipts", restored.id))).toBe("photo");
    }),
  );

  it.effect("is migrated also when a photo cannot be copied", () =>
    Effect.gen(function* isMigratedAnyway() {
      yield* backUpTodayWithoutThePhoto;
      yield* s.files.chmod(photoOf("receipts", "old"), 0o000);
      const [listed] = yield* s.call("list_books");
      expect(listed?.backupProblem).toContain("could not be copied to the backups: 1 (");
      expect(migrationsIn(bookFile("old"))).toBe(migrations.length);
      expect(migrationsIn(yield* copyBeforeUpdate)).toBe(WITH_RECEIPTS);
    }),
  );

  it.effect("is migrated also when the folder for the photos is in the way", () =>
    Effect.gen(function* isMigratedWithoutThePool() {
      const folder = s.path.join(s.home, "backups", "old");
      yield* s.files.makeDirectory(folder, { recursive: true });
      yield* s.files.writeFileString(s.path.join(folder, "receipts"), "in the way");
      const [listed] = yield* s.call("list_books");
      expect(listed?.problem).toBeUndefined();
      expect(listed?.backupProblem).toContain("could not be copied to the backups");
      expect(migrationsIn(bookFile("old"))).toBe(migrations.length);
    }),
  );
});

describe("a book a newer reeve wrote", () => {
  it.effect("is refused with what to do, and is not written to", () =>
    Effect.gen(function* isRefused() {
      yield* s.files.makeDirectory(s.path.join(s.home, "books"));
      writeOlderBook(
        bookFile("new"),
        migrations.length,
        "INSERT INTO __migrations VALUES ('29990101000000_from_the_future', 0)",
      );
      const before = yield* s.files.readFile(bookFile("new"));
      const { message } = yield* s.fails("list_accounts", { book: "new" });
      expect(message).toContain("29990101000000_from_the_future");
      expect(message).toContain("Update this reeve");
      expect(yield* s.files.readFile(bookFile("new"))).toEqual(before);
      expect((yield* s.call("list_books"))[0]?.problem).toContain("a newer reeve wrote this book");
    }),
  );
});

describe("an older book in the usual home, opened from reeve's source", () => {
  let usual: Scratch;

  let file: string;

  beforeEach(() =>
    Effect.gen(function* olderBookAtHome() {
      vi.stubEnv("XDG_CONFIG_HOME", s.home);
      const home = s.path.join(s.home, "reeve");
      file = s.path.join(home, "books", "old.sqlite");
      yield* s.files.makeDirectory(s.path.join(home, "books"), { recursive: true });
      writeOlderBook(file, APPLIED, "");
      usual = yield* reopen(home);
    }),
  );

  it.effect("is not updated, so an installed reeve still opens it", () =>
    Effect.gen(function* isNotUpdated() {
      const { message } = yield* usual.fails("list_accounts", { book: "old" });
      expect(message).toContain("Update the installed reeve");
      expect(migrationsIn(file)).toBe(APPLIED);
    }),
  );

  it.effect("is updated when REEVE_UPDATE_BOOKS says so", () =>
    Effect.gen(function* isUpdatedWhenAsked() {
      vi.stubEnv("REEVE_UPDATE_BOOKS", "1");
      yield* usual.call("list_accounts", { book: "old" });
      expect(migrationsIn(file)).toBe(migrations.length);
    }),
  );
});

describe("a book with the three updates of an abandoned experiment", () => {
  const PROPOSALS = "SELECT id, conversation, body FROM experiment_proposals ORDER BY id";

  const seed = `
    INSERT INTO accounts (id, name, type, on_budget, created_at) VALUES ('giro', 'Giro', 'asset', 1, 0);
    CREATE TABLE experiment_proposals (id TEXT PRIMARY KEY, conversation TEXT NOT NULL, body TEXT);
    CREATE INDEX experiment_proposals_conversation ON experiment_proposals (conversation);
    INSERT INTO experiment_proposals VALUES ('p1', 'c1', 'move 5'), ('p2', 'c1', NULL);
    INSERT INTO __migrations VALUES
      ('20261109231458_chemical_marvex', 0),
      ('20261110080611_tired_magus', 0),
      ('20261110081823_clumsy_miracleman', 0);`;

  const proposalsIn = (file: string) =>
    inSql(file, (client) =>
      client
        .prepare(PROPOSALS)
        .all()
        .map((row) => ({ ...row })),
    );

  const PROPOSED = [
    { id: "p1", conversation: "c1", body: "move 5" },
    { id: "p2", conversation: "c1", body: null },
  ];

  it.effect("opens, is updated, backed up, exported and restored, and keeps its rows", () =>
    Effect.gen(function* isAccepted() {
      yield* s.files.makeDirectory(s.path.join(s.home, "books"));
      writeOlderBook(bookFile("real"), APPLIED, seed);
      const names = (book: string) =>
        s
          .call("list_accounts", { book })
          .pipe(Effect.map((accounts) => accounts.map(({ name }) => name)));
      expect(yield* names("real")).toEqual(["Giro"]);
      expect(migrationsIn(bookFile("real"))).toBe(migrations.length + 3);
      expect(proposalsIn(bookFile("real"))).toEqual(PROPOSED);
      const check = yield* s.call("check_book", { id: "real" });
      expect(check).toMatchObject({ ok: true, problems: [], backupProblem: null });
      expect(check.backups.map(({ kind }) => kind).toSorted()).toEqual(["before-update", "daily"]);
      const folder = yield* s.files.makeTempDirectoryScoped({ prefix: "reeve-export-" });
      const { path } = yield* s.call("export_book", {
        book: "real",
        path: s.path.join(folder, "real.sqlite"),
      });
      for (const copy of [path, ...check.backups.map((backup) => backup.path)]) {
        expect(proposalsIn(copy)).toEqual(PROPOSED);
        const { id } = yield* s.call("restore_book", { path: copy });
        expect(yield* names(id)).toEqual(["Giro"]);
        expect(yield* s.call("check_book", { id })).toMatchObject({ ok: true });
      }
      const later = yield* reopen(s.home);
      expect(yield* later.call("list_accounts", { book: "real" })).toHaveLength(1);
      expect(proposalsIn(bookFile("real"))).toEqual(PROPOSED);
    }),
  );
});

const DAY_MS = 24 * 60 * 60 * 1000;

const atNoonOn = (day: number) => {
  vi.setSystemTime(Date.UTC(2026, 0, 1, 12) + (day - 1) * DAY_MS);
};

const january = (...days: number[]) => days.map((day) => `2026-01-${String(day).padStart(2, "0")}`);

const problemToldBy = (call: Scratch["call"]) =>
  call("list_books").pipe(Effect.map(([listed]) => listed?.backupProblem));

const transactionsIn = (file: string) =>
  inSql(
    file,
    (client) => Migrated.one(client.prepare("SELECT count(*) AS count FROM transactions")).count,
  );

const runInBook = (sql: string) => {
  inSql(bookFile("test"), (client) => {
    client.exec(sql);
  });
};

describe("the daily backup", () => {
  const daysBackedUp = Effect.gen(function* daysBackedUp() {
    const { backups } = yield* s.call("check_book", { id: "test" });
    return backups.map(({ takenAt }) => takenAt.slice(0, 10));
  });

  const openOn = Effect.fnUntraced(function* openOn(day: number, payee?: string) {
    atNoonOn(day);
    const opened = yield* reopen(s.home);
    yield* payee === undefined
      ? opened.call("list_payees", { book: "test" })
      : opened.call("create_payee", { book: "test", name: payee });
  }, Effect.scoped);

  beforeEach(() =>
    Effect.gen(function* aBook() {
      vi.useFakeTimers({ toFake: ["Date"] });
      atNoonOn(1);
      yield* s.call("create_book", { name: "Test" });
    }),
  );

  it.effect("is taken once a day, and the latest seven are kept", () =>
    Effect.gen(function* isTakenOnceADay() {
      yield* openOn(1, "first");
      yield* openOn(1, "same day");
      expect(yield* daysBackedUp).toEqual(["2026-01-01"]);
      for (let day = 2; day <= 9; day += 1) {
        yield* openOn(day, `payee ${day}`);
      }
      expect(yield* daysBackedUp).toEqual([
        "2026-01-09",
        "2026-01-08",
        "2026-01-07",
        "2026-01-06",
        "2026-01-05",
        "2026-01-04",
        "2026-01-03",
      ]);
    }),
  );

  it.effect("taken while the clock ran 400 days ahead costs no real copy", () =>
    Effect.gen(function* survivesAClockJump() {
      for (let day = 1; day <= 7; day += 1) {
        yield* openOn(day, `payee ${day}`);
      }
      yield* openOn(407, "from the future");
      expect(yield* daysBackedUp).toEqual(["2027-02-11", ...january(7, 6, 5, 4, 3, 2)]);
      for (let time = 0; time < 10; time += 1) {
        yield* openOn(8, `later ${time}`);
      }
      expect(yield* daysBackedUp).toEqual(["2027-02-11", ...january(8, 7, 6, 5, 4, 3, 2)]);
      yield* openOn(9, "next day");
      expect(yield* daysBackedUp).toEqual(["2027-02-11", ...january(9, 8, 7, 6, 5, 4, 3)]);
    }),
  );

  it.effect("is taken every day, also when each day starts a little earlier", () =>
    Effect.gen(function* everyCalendarDay() {
      for (let day = 1; day <= 4; day += 1) {
        yield* openOn(day - day / 100, `payee ${day}`);
      }
      expect(yield* daysBackedUp).toHaveLength(4);
    }),
  );

  it.effect("of a deleted book is not taken for one of a new book with its name", () =>
    Effect.gen(function* ofADeletedBook() {
      yield* s.call("create_account", { book: "test", name: "Giro" });
      yield* openOn(1, "first");
      yield* s.call("delete_book", { id: "test" });
      const { id } = yield* s.call("create_book", { name: "Test" });
      expect(id).toBe("test-2");
      const [listed] = yield* (yield* again).call("list_books");
      expect(listed).toMatchObject({ id, name: "Test" });
      expect(listed?.backupProblem).toBeUndefined();
      const deleted = yield* s.call("check_book", { id: "test" });
      expect(deleted.ok).toBe(false);
      const restored = yield* s.call("restore_book", { path: present(deleted.backups[0]).path });
      expect(yield* s.call("list_accounts", { book: restored.id })).toHaveLength(1);
    }),
  );

  it.effect("keeps seven days, however many copies one day has", () =>
    Effect.gen(function* keepsSevenDays() {
      for (let day = 1; day <= 7; day += 1) {
        yield* openOn(day, `payee ${day}`);
      }
      const folder = s.path.join(s.home, "backups", "test");
      for (const hour of ["13", "14", "15"]) {
        yield* s.files.copyFile(
          s.path.join(folder, "2026-01-07T12-00-00.000Z-daily.sqlite"),
          s.path.join(folder, `2026-01-07T${hour}-00-00.000Z-daily.sqlite`),
        );
      }
      yield* openOn(8, "payee 8");
      expect(yield* daysBackedUp).toEqual(january(8, 7, 6, 5, 4, 3, 2));
    }),
  );

  describe("of a book that lost its content", () => {
    const useAWeek = Effect.gen(function* useAWeek() {
      const { id: account } = yield* s.call("create_account", { book: "test", name: "Giro" });
      yield* s.call("create_transaction", {
        book: "test",
        account,
        date: "2026-01-02",
        amount: -100,
      });
      for (let day = 1; day <= 7; day += 1) {
        yield* openOn(day, `payee ${day}`);
      }
    });

    const spend = Effect.fnUntraced(function* spend(count: number) {
      const [account] = yield* s.call("list_accounts", { book: "test" });
      for (let n = 0; n < count; n += 1) {
        yield* s.call("create_transaction", {
          book: "test",
          account: present(account).id,
          date: "2026-01-02",
          amount: -100,
        });
      }
    });

    const EMPTY = "DELETE FROM postings; DELETE FROM transactions";

    const sizesKept = Effect.gen(function* sizesKept() {
      const { backups } = yield* s.call("check_book", { id: "test" });
      return backups.map(({ path }) => transactionsIn(path));
    });

    it.effect("keeps every older copy while the book is damaged, and says so", () =>
      Effect.gen(function* keepsOlderCopies() {
        yield* useAWeek;
        runInBook("DELETE FROM postings");
        for (let day = 8; day <= 16; day += 1) {
          yield* openOn(day, `payee ${day}`);
        }
        expect(yield* daysBackedUp).toEqual(expect.arrayContaining(january(1, 2, 3, 4, 5, 6, 7)));
        const told = "do not sum to zero: 1";
        const opened = yield* again;
        expect(yield* problemToldBy(opened.call), "also when no copy is due").toContain(told);
        expect((yield* opened.call("check_book", { id: "test" })).backupProblem).toContain(told);
        expect(logged.join("\n")).toContain(told);
      }),
    );

    it.effect.each([
      { after: "stays empty", addedOn: 0 },
      { after: "gets one transaction the next day", addedOn: 9 },
      { after: "gets one transaction after eight empty days", addedOn: 16 },
    ])("keeps one full copy when the emptied book $after, until it has regrown", ({ addedOn }) =>
      Effect.gen(function* keepsAFullCopy() {
        yield* useAWeek;
        yield* spend(9);
        yield* openOn(8, "payee 8");
        runInBook(EMPTY);
        for (let day = 9; day <= 24; day += 1) {
          if (day === addedOn) {
            yield* spend(1);
          }
          yield* openOn(day, `payee ${day}`);
        }
        const kept = yield* sizesKept;
        expect(kept.filter((size) => size === 10)).toHaveLength(1);
        expect(kept, "the folder does not grow for ever").toHaveLength(8);
        const told = yield* problemToldBy((yield* again).call);
        expect(told).toContain("and 10 in the backup of 2026-01-08");
        expect(told).toContain("If you removed them yourself, there is nothing to do");
        yield* spend(10);
        yield* openOn(25, "payee 25");
        expect(yield* problemToldBy((yield* again).call)).toBeUndefined();
        expect(yield* daysBackedUp).toEqual(january(25, 24, 23, 22, 21, 20, 19));
      }),
    );

    it.effect("keeps the copy with the most accounts too", () =>
      Effect.gen(function* keepsTheAccounts() {
        yield* useAWeek;
        runInBook(`${EMPTY}; DELETE FROM accounts WHERE type = 'asset'`);
        for (let day = 8; day <= 16; day += 1) {
          yield* openOn(day, `payee ${day}`);
        }
        expect(yield* daysBackedUp).toContain("2026-01-07");
        expect(yield* problemToldBy((yield* again).call)).toContain("accounts: 0, and 1 in");
      }),
    );

    it.effect("rotates again once the content is back", () =>
      Effect.gen(function* rotatesAgain() {
        yield* useAWeek;
        const rows = inSql(bookFile("test"), (client) => {
          client.exec(
            "CREATE TABLE put_aside AS SELECT * FROM postings; DELETE FROM postings WHERE true",
          );
          return client.prepare("SELECT * FROM put_aside").all().length;
        });
        expect(rows).toBe(2);
        yield* openOn(8, "payee 8");
        expect(yield* problemToldBy((yield* again).call)).toContain("damaged");
        inSql(bookFile("test"), (client) => {
          client.exec("INSERT INTO postings SELECT * FROM put_aside; DROP TABLE put_aside");
        });
        expect(yield* problemToldBy((yield* again).call)).toBeUndefined();
        yield* openOn(9, "payee 9");
        expect(yield* daysBackedUp).toEqual(january(9, 8, 7, 6, 5, 4, 3));
      }),
    );
  });

  it.effect("removes what an interrupted one left a day ago, and nothing newer", () =>
    Effect.gen(function* removesInterrupted() {
      const folder = s.path.join(s.home, "backups", "test");
      yield* s.files.makeDirectory(folder, { recursive: true });
      const leave = Effect.fnUntraced(function* leave(name: string, at: number) {
        yield* s.files.writeFileString(s.path.join(folder, name), "half a copy");
        yield* s.files.utimes(s.path.join(folder, name), at / 1000, at / 1000);
      });
      const old = "11111111-1111-4111-8111-111111111111.partial";
      const recent = "22222222-2222-4222-8222-222222222222.partial";
      const now = Date.UTC(2026, 0, 3, 12);
      yield* leave(old, now - DAY_MS - 1000);
      yield* leave(`${old}-journal`, now - DAY_MS - 1000);
      yield* leave("mine.partial", now - 9 * DAY_MS);
      yield* leave(recent, now - DAY_MS / 24);
      yield* openOn(3, "payee");
      const left = yield* s.files.readDirectory(folder);
      expect(left.filter((name) => name.includes(".partial")).toSorted()).toEqual([
        recent,
        "mine.partial",
      ]);
    }),
  );

  it.effect("of a book nobody changed does not push out an older state", () =>
    Effect.gen(function* keepsOlderStates() {
      yield* openOn(1, "first");
      yield* openOn(2);
      for (let day = 3; day <= 12; day += 1) {
        yield* openOn(day);
      }
      expect(
        yield* daysBackedUp,
        "the third differs from the second only in the undo counter an open moves",
      ).toEqual(["2026-01-03", "2026-01-02", "2026-01-01"]);
    }),
  );

  it.effect("leaves files alone that reeve did not name", () =>
    Effect.gen(function* leavesOthersAlone() {
      const mine = s.path.join(s.home, "backups", "test", "2020-01-01 mine.sqlite");
      yield* s.files.makeDirectory(s.path.dirname(mine), { recursive: true });
      yield* s.files.writeFileString(mine, "mine");
      for (let day = 1; day <= 9; day += 1) {
        yield* openOn(day, `payee ${day}`);
      }
      expect(yield* s.files.readFileString(mine)).toBe("mine");
    }),
  );

  it.effect("that fails leaves the book working, and is logged and told", () =>
    Effect.gen(function* failsLoudly() {
      yield* obstructBackups;
      const opened = yield* again;
      yield* opened.call("create_payee", { book: "test", name: "Still works" });
      expect(logged.join("\n")).toContain("Could not back up the book test");
      const [listed] = yield* opened.call("list_books");
      expect(listed?.backupProblem).toBeTruthy();
      expect((yield* opened.call("check_book", { id: "test" })).backupProblem).toBe(
        listed?.backupProblem,
      );
    }),
  );

  it.effect("is taken while the book stays open", () =>
    Effect.gen(function* isTakenWhileOpen() {
      const running = yield* reopen(s.home);
      yield* running.call("create_book", { name: "Left open" });
      yield* TestClock.adjust("1 hour");
      const { backups } = yield* running.call("check_book", { id: "left-open" });
      expect(backups.map(({ kind }) => kind)).toEqual(["daily"]);
    }),
  );
});

describe("checking a book", () => {
  beforeEach(() =>
    Effect.gen(function* aBookWithATransaction() {
      yield* s.call("create_book", { name: "Test" });
      const { id: account } = yield* s.call("create_account", { name: "Checking" });
      yield* s.call("create_transaction", { account, date: "2026-01-02", amount: -100 });
    }),
  );

  const problems = again.pipe(
    Effect.flatMap((opened) => opened.call("check_book", { id: "test" })),
    Effect.map((check) => ({ ok: check.ok, problems: check.problems })),
  );

  it.effect("finds nothing wrong with a healthy book", () =>
    Effect.gen(function* healthy() {
      expect(yield* problems).toEqual({ ok: true, problems: [] });
    }),
  );

  it.effect("finds a transaction that lost its postings", () =>
    Effect.gen(function* lostPostings() {
      inSql(bookFile("test"), (client) => {
        client.exec("DELETE FROM postings");
      });
      expect(yield* problems).toEqual({
        ok: false,
        problems: ["Transactions whose postings are missing or do not sum to zero: 1"],
      });
    }),
  );

  it.effect("finds a row that names a missing one", () =>
    Effect.gen(function* missingRow() {
      inSql(bookFile("test"), (client) => {
        client.exec("PRAGMA foreign_keys = OFF; DELETE FROM accounts WHERE name = 'Checking'");
      });
      expect(yield* problems).toEqual({
        ok: false,
        problems: ['Rows of "postings" that name a missing row of "accounts": 1'],
      });
    }),
  );

  it.effect("finds a damaged page", () =>
    Effect.gen(function* damagedPage() {
      damageTable({ file: bookFile("test") }, "tags");
      expect((yield* problems).ok).toBe(false);
    }),
  );

  it.effect("answers for a file that is no book", () =>
    Effect.gen(function* noBook() {
      yield* s.files.writeFileString(bookFile("scribbled"), "scribbled over");
      expect(yield* s.call("check_book", { id: "scribbled" })).toMatchObject({
        ok: false,
        problems: ["The book cannot be read: file is not a database"],
      });
    }),
  );
});
