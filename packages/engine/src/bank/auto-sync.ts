import { eq } from "drizzle-orm";
import { Duration, Effect, Schedule } from "effect";
import { readSettings } from "../book.ts";
import { Books } from "../books.ts";
import { accounts } from "../db/schema.ts";
import { bookIds } from "../home.ts";
import { bankConnections, bankLinks } from "./schema.ts";
import { syncAccounts } from "./sync.ts";
import { nowMillis } from "../clock.ts";

const SPACING_MS = 6 * 60 * 60 * 1000;

const TICK = Duration.minutes(15);

const syncDueInBook = Effect.fnUntraced(function* syncDueInBook(id: string, now: number) {
  const books = yield* Books;
  const book = yield* books.open(id);
  if (!readSettings(book.db).bankAutoSync) {
    return;
  }
  const due = book.db
    .select({ link: bankLinks, consent: bankConnections.status })
    .from(bankLinks)
    .innerJoin(bankConnections, eq(bankConnections.id, bankLinks.connectionId))
    .innerJoin(accounts, eq(accounts.id, bankLinks.accountId))
    .where(eq(accounts.closed, false))
    .all()
    .filter(
      ({ link, consent }) =>
        consent === "active" &&
        (link.retryAfter === null || link.retryAfter <= now) &&
        (link.lastSyncedAt === null || now - link.lastSyncedAt >= SPACING_MS),
    );
  for (const { link } of due) {
    yield* syncAccounts(book, books, { account: link.accountId });
  }
});

export const syncDueBankAccounts = Effect.fnUntraced(function* syncDueBankAccounts(
  now: number = nowMillis(),
) {
  const books = yield* Books;
  for (const id of bookIds(books.home)) {
    yield* syncDueInBook(id, now).pipe(
      Effect.catchCause((cause) => Effect.logWarning(`Bank sync of the book ${id} failed`, cause)),
    );
  }
});

export const bankAutoSync = syncDueBankAccounts().pipe(
  Effect.catchCause((cause) => Effect.logWarning("Bank sync pass failed", cause)),
  Effect.repeat(Schedule.spaced(TICK)),
  Effect.asVoid,
);
