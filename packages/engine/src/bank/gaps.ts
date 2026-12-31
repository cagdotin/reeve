import { addDays, dayToInt, intToDay, today } from "@reeve/contract/rules";
import { and, eq, lte, max } from "drizzle-orm";
import { DateTime } from "effect";
import type { Book } from "../book.ts";
import { nowMillis } from "../clock.ts";
import * as t from "../db/schema.ts";
import { todayNumber } from "./links.ts";
import type { LinkRow } from "./links.ts";

const WINDOW_DAYS = 89;

const SAID_FOR_MS = 7 * 86_400_000;

export interface Reach {
  readonly from: number;
  readonly longest: boolean;
  readonly after: number | null;
}

export interface Missed {
  readonly missedFrom: number | null;
  readonly missedTo: number | null;
  readonly missedAt: number | null;
}

const windowStart = () => dayToInt(addDays(today(), -WINDOW_DAYS));

const latestTaken = (book: Book, account: string, until: number) =>
  book.db
    .select({ day: max(t.seenImports.date) })
    .from(t.seenImports)
    .where(and(eq(t.seenImports.accountId, account), lte(t.seenImports.date, until)))
    .get()?.day ?? until;

export const plainReach = (link: LinkRow, { after }: Reach): Reach => ({
  from: Math.max(link.historyStart, windowStart()),
  longest: false,
  after,
});

export const reachOf = (book: Book, link: LinkRow): Reach => {
  const window = windowStart();
  const last =
    link.lastSyncedAt === null
      ? null
      : todayNumber(DateTime.toDate(DateTime.makeUnsafe(link.lastSyncedAt)));
  const after = last !== null && last < window ? last : null;
  if (last === null) {
    return { from: link.historyStart, longest: true, after };
  }
  const from = after === null ? window : latestTaken(book, link.accountId, after);
  return { from: Math.max(link.historyStart, from), longest: after !== null, after };
};

const NOTHING_MISSED: Missed = { missedFrom: null, missedTo: null, missedAt: null };

export const missedAfter = (
  { after }: Reach,
  link: LinkRow,
  fetched: readonly number[],
): Missed => {
  let oldest = windowStart();
  for (const day of fetched) {
    oldest = Math.min(oldest, day);
  }
  if (after !== null && oldest > after) {
    return {
      missedFrom: after,
      missedTo: dayToInt(addDays(intToDay(oldest), -1)),
      missedAt: nowMillis(),
    };
  }
  const { missedAt, missedFrom, missedTo } = link;
  const age = missedAt === null ? null : nowMillis() - missedAt;
  return age !== null && age >= 0 && age < SAID_FOR_MS
    ? { missedAt, missedFrom, missedTo }
    : NOTHING_MISSED;
};

export const missedMessage = ({ missedFrom, missedTo }: Missed): readonly string[] =>
  missedFrom === null || missedTo === null
    ? []
    : [
        `The bank gave nothing from ${intToDay(missedFrom)} to ${intToDay(missedTo)}, after the last fetch. If the account had transactions then, import a file from the bank for those days`,
      ];
