import { addDays, dayToInt, intToDay } from "@reeve/contract/rules";
import { Option, Predicate, Schema } from "effect";
import type { Book } from "../book.ts";
import { nowMillis } from "../clock.ts";
import { rowReader } from "../db/rows.ts";
import { RawLine } from "./client.ts";

const DOUBT_DAYS = 7;

const NAMED_AT_MOST = 3;

const DAY_MS = 86_400_000;

const Count = rowReader(Schema.Struct({ count: Schema.Finite }));

const julianDay = (table: string) =>
  `julianday(substr(${table}.date, 1, 4) || '-' || substr(${table}.date, 5, 2) || '-' || substr(${table}.date, 7, 2))`;

const PERHAPS_DOUBLE = `
  WITH filed AS MATERIALIZED (
    SELECT near.account_id, near.amount, near.transaction_id, other.payee_id, written.date
    FROM imported_rows written
    JOIN transactions other ON other.id = written.transaction_id
    JOIN postings near ON near.transaction_id = other.id AND +near.account_id = written.account_id
    JOIN seen_imports seen ON seen.account_id = near.account_id AND seen.imported_id = near.imported_id
    WHERE written.account_id = ? AND written.imported_id IS NULL AND written.date != seen.date
  )
  SELECT count(*) AS count FROM seen_imports came
  JOIN postings own ON own.account_id = came.account_id AND own.imported_id = came.imported_id
  JOIN transactions line ON line.id = own.transaction_id
  WHERE came.account_id = ? AND came.first_seen_at >= ?
    AND abs(line.created_at - came.first_seen_at) < 60000
    AND NOT EXISTS (
      SELECT 1 FROM imported_rows its
      WHERE its.transaction_id = line.id AND +its.account_id = own.account_id AND its.imported_id IS NULL
    )
    AND EXISTS (
      SELECT 1 FROM filed
      WHERE filed.account_id = own.account_id AND filed.amount = own.amount
        AND filed.transaction_id != line.id AND filed.payee_id IS line.payee_id
        AND abs(${julianDay("filed")} - ${julianDay("line")}) <= 7
    )`;

const BANK_IDS = "SELECT imported_id FROM seen_imports WHERE line IS NOT NULL";

const SENT_BY_THE_BANK = `
  SELECT own.amount, tx.date FROM postings own
  JOIN transactions tx ON tx.id = own.transaction_id
  WHERE own.account_id = ? AND tx.date BETWEEN ? AND ?
    AND (own.imported_id IN (${BANK_IDS}) OR EXISTS (
      SELECT 1 FROM imported_rows its
      WHERE its.transaction_id = tx.id AND +its.account_id = own.account_id
        AND its.imported_id IN (${BANK_IDS})
    ))`;

const Added = rowReader(Schema.Struct({ date: Schema.Finite, amount: Schema.Finite }));

type AddedRow = ReturnType<typeof Added.one>;

const BESIDE_A_FILES_ROW = `
  WITH under_a_files_id AS MATERIALIZED (
    SELECT near.account_id, near.amount, near.transaction_id, other.date
    FROM postings near
    JOIN transactions other ON other.id = near.transaction_id
    WHERE near.imported_id IS NOT NULL AND near.imported_id NOT IN (${BANK_IDS})
      AND NOT EXISTS (
        SELECT 1 FROM imported_rows its
        WHERE its.transaction_id = other.id AND +its.account_id = near.account_id
          AND its.imported_id IN (${BANK_IDS})
      )
  )
  SELECT line.date, came.amount
  FROM seen_imports came
  JOIN postings own ON own.account_id IN (SELECT id FROM accounts)
    AND own.imported_id = came.imported_id AND own.amount = came.amount
  JOIN transactions line ON line.id = own.transaction_id
  WHERE came.account_id = ? AND came.first_seen_at >= ? AND came.line ->> '$.added'
    AND (own.account_id = came.account_id OR NOT EXISTS (
      SELECT 1 FROM seen_imports mine
      WHERE mine.account_id = own.account_id AND mine.imported_id = own.imported_id
    ))
    AND EXISTS (
      SELECT 1 FROM under_a_files_id near
      WHERE near.account_id = own.account_id AND near.amount = own.amount
        AND near.transaction_id != line.id
        AND abs(${julianDay("near")} - ${julianDay("line")}) <= 7
    )
  ORDER BY line.date, line.rowid`;

const Taken = rowReader(
  Schema.Struct({
    id: Schema.String,
    date: Schema.Finite,
    amount: Schema.Finite,
    payee: Schema.NullOr(Schema.String),
    importedPayee: Schema.NullOr(Schema.String),
    kept: Schema.NullOr(Schema.String),
    filedDate: Schema.Finite,
    filedPayee: Schema.NullOr(Schema.String),
    nowPayee: Schema.NullOr(Schema.String),
  }),
);

type TakenRow = ReturnType<typeof Taken.one>;

const TAKEN_FOR_EARLIER = `
  SELECT seen.imported_id AS id, taken.date, seen.amount, seen.payee, taken.payee AS importedPayee,
    seen.line AS kept, filed.date AS filedDate, filed.payee AS filedPayee, payees.name AS nowPayee
  FROM seen_imports seen
  JOIN imported_rows taken ON taken.account_id = seen.account_id AND taken.imported_id = seen.imported_id
  JOIN imported_rows filed ON filed.transaction_id = taken.transaction_id
    AND filed.account_id = seen.account_id AND filed.imported_id IS NULL
  JOIN transactions tx ON tx.id = taken.transaction_id
  LEFT JOIN payees ON payees.id = tx.payee_id
  WHERE seen.account_id = ? AND seen.first_seen_at >= ?
  ORDER BY taken.date, taken.id`;

const decodeKept = Schema.decodeUnknownOption(
  Schema.fromJsonString(Schema.Struct({ line: RawLine })),
);

const daysOf = ({ date, kept }: TakenRow): ReadonlySet<string> => {
  const line = Option.getOrUndefined(decodeKept(kept))?.line;
  const days = [line?.booking_date, line?.value_date, line?.transaction_date];
  return new Set([intToDay(date), ...days.filter(Predicate.isString)]);
};

const isSameName = (one: string | null, other: string | null) =>
  one !== null && one.toLowerCase() === other?.toLowerCase();

const agrees = (row: TakenRow) =>
  daysOf(row).has(intToDay(row.filedDate)) ||
  (row.filedPayee !== null &&
    (isSameName(row.importedPayee, row.filedPayee) || isSameName(row.payee, row.nowPayee)));

const takenForEarlier = (rows: readonly TakenRow[], from: number) =>
  [...Map.groupBy(rows, ({ id }) => id).values()].flatMap((filed) =>
    filed.every((row) => row.filedDate < from && !agrees(row)) ? filed.slice(0, 1) : [],
  );

const perhapsDouble = (lines: number) =>
  `${lines} new line${lines === 1 ? "" : "s"} may already be here from a file that gives another day. Look for a double, and merge the two if it is one`;

const money = (cents: number) => (cents / 100).toFixed(2);

const listed = (names: readonly string[]) => {
  const more = names.length - NAMED_AT_MOST;
  const all = more > 0 ? [...names.slice(0, NAMED_AT_MOST), `${more} more`] : names;
  return all.join("; ");
};

const perhapsFiled = (lines: readonly AddedRow[]) => {
  const named = lines.map(({ amount, date }) => `${money(amount)} on ${intToDay(date)}`);
  return `${lines.length} new line${lines.length === 1 ? "" : "s"} may already be here from a file: ${listed(named)}. Look for a double, and merge the two if it is one`;
};

const perhapsLost = (lines: readonly TakenRow[]) => {
  const named = lines.map(
    ({ amount, date, filedDate }) =>
      `${money(amount)} on ${intToDay(date)} for the one on ${intToDay(filedDate)}`,
  );
  return `${lines.length} line${lines.length === 1 ? " was" : "s were"} taken for a transaction imported from before the first day, with another payee and day: ${listed(named)}. If they are two purchases, add the missing one by hand`;
};

interface FileRow {
  readonly index: number;
  readonly date: string;
  readonly amount: number;
}

const daysFrom = (date: string, days: number) => dayToInt(addDays(date, days));

export const besideTheBanks = <Row extends FileRow>(
  book: Book,
  account: string,
  rows: readonly Row[],
  outcomes: readonly { readonly index: number; readonly status: string }[],
): readonly Row[] => {
  const fresh = new Set(outcomes.flatMap(({ index, status }) => (status === "new" ? [index] : [])));
  const added = rows.filter(({ index }) => fresh.has(index));
  const days = added.map(({ date }) => date).toSorted();
  const [first] = days;
  const last = days.at(-1);
  if (first === undefined || last === undefined) {
    return [];
  }
  const sent = Added.all(
    book.client.prepare(SENT_BY_THE_BANK),
    account,
    daysFrom(first, -DOUBT_DAYS),
    daysFrom(last, DOUBT_DAYS),
  );
  const daysOfAmount = Map.groupBy(sent, ({ amount }) => amount);
  return added.filter(({ amount, date }) => {
    const near = daysOfAmount.get(amount);
    if (near === undefined) {
      return false;
    }
    const from = daysFrom(date, -DOUBT_DAYS);
    const to = daysFrom(date, DOUBT_DAYS);
    return near.some((line) => line.date >= from && line.date <= to);
  });
};

export const warningOfBanks = (rows: readonly FileRow[]): string | null => {
  if (rows.length === 0) {
    return null;
  }
  const named = rows.map(({ amount, date }) => `${money(amount)} on ${date}`);
  return `${rows.length} new row${rows.length === 1 ? "" : "s"} may already be here from the bank: ${listed(named)}. Look for a double, and merge the two if it is one`;
};

export const doubtsOf = (book: Book, account: string, from: number): readonly string[] => {
  const since = nowMillis() - DOUBT_DAYS * DAY_MS;
  const { count } = Count.one(book.client.prepare(PERHAPS_DOUBLE), account, account, since);
  const taken = takenForEarlier(
    Taken.all(book.client.prepare(TAKEN_FOR_EARLIER), account, since),
    from,
  );
  const filed = Added.all(book.client.prepare(BESIDE_A_FILES_ROW), account, since);
  return [
    ...(filed.length === 0 ? [] : [perhapsFiled(filed)]),
    ...(count === 0 ? [] : [perhapsDouble(count)]),
    ...(taken.length === 0 ? [] : [perhapsLost(taken)]),
  ];
};
