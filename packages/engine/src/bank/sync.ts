import type { BankError } from "@reeve/contract";
import type { BankLinkStatus, BankSyncResult } from "@reeve/contract/catalog";
import { addDays, dayToInt, intToDay, today } from "@reeve/contract/rules";
import { and, eq, inArray, isNull, notInArray, sum } from "drizzle-orm";
import { DateTime, Effect, Option, pipe, Result, Schema } from "effect";
import type { Book } from "../book.ts";
import type { Books } from "../books.ts";
import * as t from "../db/schema.ts";
import { homeOfBook } from "../home.ts";
import { importRows } from "../imports/reconcile.ts";
import type { RowToImport } from "../imports/reconcile.ts";
import type { ImportResult } from "../imports/types.ts";
import { postStartingBalance } from "../ledger/accounts.ts";
import { runInBook, runQuietly } from "../run-in-book.ts";
import type { DomainError } from "../run-in-book.ts";
import { bankClient, ProviderTransaction } from "./client.ts";
import type { FetchedLine, ProviderBalance } from "./client.ts";
import { readCredentials } from "./credentials.ts";
import type { BankOfLine } from "../imports/payee-text.ts";
import { connectionRow, fetchesToday, linkRow, todayNumber } from "./links.ts";
import type { LinkRow } from "./links.ts";
import {
  counterpartyAccount,
  isBookedBalance,
  lineDay,
  lineIds,
  mapLine,
  pickBalance,
} from "./rows.ts";
import type { LineContext } from "./rows.ts";
import { bankConnections, bankLinks } from "./schema.ts";
import { defined } from "../defined.ts";
import { nowMillis, isoOfMillis } from "../clock.ts";
import type { BookInput } from "../handler.ts";
import { changeRow } from "../db/change.ts";
import { rowReader } from "../db/rows.ts";

const FETCHES_PER_DAY = 4;

const WINDOW_DAYS = 89;

const RETRY_WAIT_MS = 6 * 60 * 60 * 1000;

const CLAIM_MS = 2 * 60 * 1000;

const REAUTH_CODES = new Set([
  "EXPIRED_SESSION",
  "CLOSED_SESSION",
  "REVOKED_SESSION",
  "SESSION_DOES_NOT_EXIST",
  "WRONG_SESSION_STATUS",
  "401",
]);

const statusOfError = (error: BankError): BankLinkStatus => {
  if (error.code === "ASPSP_RATE_LIMIT_EXCEEDED" || error.code === "429") {
    return "rate_limited";
  }
  if (error.code !== null && REAUTH_CODES.has(error.code)) {
    return "reauth_required";
  }
  return "failed";
};

const untouched = (
  link: Pick<LinkRow, "accountId" | "bankBalance">,
  status: BankLinkStatus,
  message: string | null,
): BankSyncResult => ({
  account: link.accountId,
  status,
  message,
  added: 0,
  updated: 0,
  unchanged: 0,
  dismissed: 0,
  conflicts: 0,
  bankBalance: link.bankBalance,
});

const setLink = (book: Book, account: string, change: Partial<LinkRow>) =>
  book.db.update(bankLinks).set(change).where(eq(bankLinks.accountId, account)).run();

type Claim =
  | { readonly kind: "refused"; readonly result: BankSyncResult }
  | {
      readonly kind: "go";
      readonly link: LinkRow;
      readonly bank: BankOfLine;
      readonly first: boolean;
    };

const refuse = (book: Book, link: LinkRow, status: BankLinkStatus, message: string): Claim => {
  setLink(book, link.accountId, { status, statusMessage: message });
  return { kind: "refused", result: untouched(link, status, message) };
};

const claim = (book: Book, account: string, force: boolean, now: number): Claim => {
  const link = linkRow(book, account);
  const connection = connectionRow(book, link.connectionId);
  if (
    connection.status !== "active" ||
    (connection.validUntil !== null && connection.validUntil <= now)
  ) {
    changeRow(book.db, bankConnections, connection.id, { status: "expired" });
    return refuse(book, link, "reauth_required", `The consent at ${connection.aspspName} ended`);
  }
  if (link.syncStartedAt !== null && now - link.syncStartedAt < CLAIM_MS) {
    return { kind: "refused", result: untouched(link, link.status, "A fetch is already running") };
  }
  if (
    !force &&
    link.status === "rate_limited" &&
    link.retryAfter !== null &&
    link.retryAfter > now
  ) {
    return {
      kind: "refused",
      result: untouched(
        link,
        "rate_limited",
        `The bank asked to wait until ${isoOfMillis(link.retryAfter)}`,
      ),
    };
  }
  const day = todayNumber(DateTime.toDate(DateTime.makeUnsafe(now)));
  const used = fetchesToday(link, day);
  if (!force && used >= FETCHES_PER_DAY) {
    return {
      kind: "refused",
      result: untouched(
        link,
        "rate_limited",
        `${used} fetches today already, the most banks allow`,
      ),
    };
  }
  setLink(book, account, { syncStartedAt: now, fetchDay: day, fetchCount: used + 1 });
  return {
    kind: "go",
    link,
    bank: { name: connection.aspspName, country: connection.aspspCountry },
    first: link.lastSyncedAt === null,
  };
};

const noPosting = (book: Book, account: string) =>
  book.db
    .select({ id: t.postings.id })
    .from(t.postings)
    .where(eq(t.postings.accountId, account))
    .limit(1)
    .get() === undefined;

const countOf = (rows: readonly { readonly status: string }[], status: string) =>
  rows.filter((row) => row.status === status).length;

type BankRow = RowToImport & { readonly importedId: string; readonly kept: t.KeptLine };

const planLines = (
  lines: readonly FetchedLine[],
  context: LineContext & { readonly start: number },
) => {
  const origin = {
    source: "bank",
    bank: { name: context.bank.name, country: context.bank.country },
    currency: context.currency,
  } as const;
  const leftOut: t.LeftOutLine[] = [];
  const mapped = lines.flatMap(({ decoded, raw }) => {
    const line = decoded === null ? null : mapLine(decoded, context);
    if (decoded === null || line === null || line.kind === "other_currency") {
      leftOut.push({ ...origin, line: raw });
      return [];
    }
    return [{ decoded, raw, line }];
  });
  const ids = lineIds(mapped.map(({ decoded }) => decoded));
  const readable = mapped.flatMap(({ decoded, line, raw }) => {
    if (line.kind === "row" && !ids.changesWithItsDay(decoded)) {
      return [{ raw, row: line.row, importedId: ids.next(decoded) }];
    }
    leftOut.push({ ...origin, line: raw });
    return [];
  });
  const rows: BankRow[] = [];
  for (const { importedId, raw, row } of readable) {
    if (lineDay(row) >= context.start) {
      rows.push({
        ...row,
        index: rows.length,
        importedId,
        counterpartyAccount: counterpartyAccount(raw),
        kept: { ...origin, line: raw },
      });
    }
  }
  return { rows, leftOut };
};

const keepLines = (book: Book, account: string, rows: readonly BankRow[], result: ImportResult) => {
  for (const outcome of result.rows) {
    if (outcome.status === "conflict") {
      continue;
    }
    const row = defined(rows[outcome.index]);
    book.db
      .update(t.seenImports)
      .set({ line: row.kept })
      .where(
        and(
          eq(t.seenImports.accountId, account),
          eq(t.seenImports.importedId, row.importedId),
          isNull(t.seenImports.line),
        ),
      )
      .run();
  }
};

const keepLeftOut = (book: Book, account: string, lines: readonly t.LeftOutLine[]) => {
  for (const line of lines) {
    book.db
      .insert(t.leftOutLines)
      .values({ accountId: account, line, firstSeenAt: nowMillis() })
      .onConflictDoNothing()
      .run();
  }
};

const decodeTransaction = Schema.decodeUnknownOption(ProviderTransaction);

export const restoreLines = (book: Book, account: string, importedIds: readonly string[]) => {
  const seen = and(
    eq(t.seenImports.accountId, account),
    inArray(t.seenImports.importedId, importedIds),
  );

  const rows = book.db
    .select({ importedId: t.seenImports.importedId, kept: t.seenImports.line })
    .from(t.seenImports)
    .where(seen)
    .all()
    .flatMap(({ importedId, kept }) => {
      if (kept === null) {
        return [];
      }
      const decoded = decodeTransaction(kept.line);
      if (Option.isNone(decoded)) {
        return [];
      }
      const mapped = mapLine(decoded.value, { bank: kept.bank, currency: kept.currency });
      return mapped.kind === "row"
        ? [{ ...mapped.row, importedId, counterpartyAccount: counterpartyAccount(kept.line) }]
        : [];
    })
    .map((row, index) => ({ ...row, index }));

  book.db
    .delete(t.seenImports)
    .where(
      and(
        seen,
        notInArray(
          t.seenImports.importedId,
          rows.map((row) => row.importedId),
        ),
      ),
    )
    .run();
  importRows(book, account, rows, { reconcile: true, titleCase: true, dryRun: false });
};

const failLink = (
  book: Book,
  books: Books["Service"],
  link: LinkRow,
  status: BankLinkStatus,
  message: string,
) =>
  runQuietly(books, book, () => {
    setLink(book, link.accountId, {
      syncStartedAt: null,
      status,
      statusMessage: message,
      retryAfter: nowMillis() + RETRY_WAIT_MS,
    });
    if (status === "reauth_required") {
      changeRow(book.db, bankConnections, link.connectionId, { status: "expired" });
    }
    return untouched(link, status, message);
  });

const Count = rowReader(Schema.Struct({ count: Schema.Finite }));

const julianDay = (table: string) =>
  `julianday(substr(${table}.date, 1, 4) || '-' || substr(${table}.date, 5, 2) || '-' || substr(${table}.date, 7, 2))`;

const daysFromLine = (table: string) => `abs(${julianDay(table)} - ${julianDay("line")})`;

const DOUBTFUL = `
  SELECT count(*) AS count FROM transactions line
  JOIN postings own ON own.transaction_id = line.id AND own.account_id = ?
  WHERE line.id IN (SELECT value FROM json_each(?)) AND EXISTS (
    SELECT 1 FROM postings near
    JOIN transactions other ON other.id = near.transaction_id
    LEFT JOIN imported_rows filed ON filed.transaction_id = other.id AND filed.account_id = near.account_id
    LEFT JOIN seen_imports seen ON seen.account_id = near.account_id AND seen.imported_id = near.imported_id
    WHERE near.account_id = own.account_id AND near.amount = own.amount AND other.id != line.id
      AND (
        (other.payee_id IS line.payee_id AND filed.imported_id IS NULL AND filed.date != seen.date
          AND ${daysFromLine("filed")} <= 7)
        OR (near.imported_id IS NULL AND other.date < ?
          AND (other.imported_payee IS NOT NULL OR filed.id IS NOT NULL)
          AND ${daysFromLine("other")} <= 7)
      )
  )`;

const doubtfulLines = (book: Book, account: string, added: readonly string[], from: number) =>
  Count.one(book.client.prepare(DOUBTFUL), account, JSON.stringify(added), from).count;

const doubtMessage = (lines: number) =>
  lines === 0
    ? null
    : `${lines} new line${lines === 1 ? "" : "s"} may already be here, from a file that gives another day or from before this fetch's first day. Look for a double, and merge the two if it is one`;

const syncOne = Effect.fnUntraced(function* syncOne(
  book: Book,
  books: Books["Service"],
  account: string,
  force: boolean,
): Effect.fn.Return<BankSyncResult, DomainError> {
  const now = nowMillis();
  const claimed = yield* runQuietly(books, book, () => claim(book, account, force, now));
  if (claimed.kind === "refused") {
    return claimed.result;
  }
  const { link, bank, first } = claimed;
  const credentials = readCredentials(homeOfBook(book.file));
  if (credentials === null) {
    return yield* failLink(
      book,
      books,
      link,
      "failed",
      "No Enable Banking key is set up on this computer",
    );
  }
  const client = bankClient(credentials);
  const latest = today();
  const window = dayToInt(addDays(latest, -WINDOW_DAYS));
  const from = first ? link.historyStart : Math.max(link.historyStart, window);
  const fetched = yield* Effect.result(
    Effect.all({
      lines: client.transactions({
        account: link.providerAccountId,
        from: intToDay(from),
        to: latest,
        longest: first,
      }),
      balances: client
        .balances(link.providerAccountId)
        .pipe(Effect.orElseSucceed((): readonly ProviderBalance[] => [])),
    }),
  );

  if (Result.isFailure(fetched)) {
    const error = fetched.failure;
    return yield* failLink(book, books, link, statusOfError(error), error.message);
  }

  const applying = Effect.gen(function* applying() {
    const { lines, balances } = fetched.success;
    const { rows, leftOut } = planLines(lines, {
      bank,
      currency: link.currency,
      start: link.historyStart,
    });
    const balance = pickBalance(balances, link.currency);
    const options = { reconcile: true, titleCase: true, linked: true, from };
    const preview = yield* runInBook(books, book, true, () =>
      importRows(book, account, rows, { ...options, dryRun: true }),
    );
    const previewOf = (status: string) => countOf(preview.rows, status);
    const startingFrom =
      first && balance !== null && isBookedBalance(balance.type) ? balance : null;
    const writes = previewOf("new") + previewOf("update") > 0 || startingFrom !== null;
    const finish = (result: Pick<ImportResult, "added" | "rows">, setsStart: boolean) => {
      const conflicts = countOf(result.rows, "conflict") + leftOut.length;
      keepLeftOut(book, account, leftOut);
      const reason = `${conflicts} line${conflicts === 1 ? "" : "s"} from the bank could not be taken: an id came back with another amount, or the line was unreadable or in another currency`;
      const startsOff = setsStart
        ? ". The starting balance counts what was left out, so correct it if that comes in later"
        : "";
      const doubt = doubtMessage(doubtfulLines(book, account, result.added, from));
      const problems = [
        ...(conflicts > 0 ? [`${reason}${startsOff}`] : []),
        ...(doubt === null ? [] : [doubt]),
      ];
      const message = problems.length > 0 ? problems.join(". ") : null;
      const status: BankLinkStatus = message === null ? "ok" : "attention";

      const synced = {
        syncStartedAt: null,
        retryAfter: null,
        status,
        statusMessage: message,
        lastSyncedAt: nowMillis(),
      };

      setLink(
        book,
        account,
        balance === null
          ? synced
          : {
              ...synced,
              bankBalance: balance.amount,
              bankBalanceType: balance.type,
              bankBalanceAt: nowMillis(),
            },
      );
      return { status, message, conflicts };
    };

    const applied = yield* writes
      ? runInBook(books, book, false, () => {
          const start = noPosting(book, account) ? startingFrom : null;
          const result = importRows(book, account, rows, { ...options, dryRun: false });
          keepLines(book, account, rows, result);
          if (start !== null) {
            addStartingBalance(book, account, rows, start.amount, leftOut.length);
          }
          return { result, ...finish(result, start !== null) };
        })
      : runQuietly(books, book, () => {
          keepLines(book, account, rows, preview);
          return { result: preview, ...finish(preview, false) };
        });
    const { result, status, message, conflicts } = applied;
    return {
      account,
      status,
      message,
      added: countOf(result.rows, "new"),
      updated: countOf(result.rows, "update"),
      unchanged: countOf(result.rows, "duplicate"),
      dismissed: countOf(result.rows, "dismissed"),
      conflicts,
      bankBalance: balance?.amount ?? link.bankBalance,
    };
  });
  const outcome = yield* Effect.result(applying);
  if (Result.isSuccess(outcome)) {
    return outcome.success;
  }
  const message = `The lines could not be saved: ${outcome.failure.message}`;
  return yield* failLink(book, books, link, "failed", message);
});

const addStartingBalance = (
  book: Book,
  account: string,
  rows: readonly RowToImport[],
  bankBalance: number,
  refused: number,
) => {
  const held = book.db
    .select({ total: sum(t.postings.amount) })
    .from(t.postings)
    .where(eq(t.postings.accountId, account))
    .get();
  const amount = bankBalance - Number(held?.total ?? 0);
  if (amount === 0) {
    return;
  }
  let oldest = today();
  for (const row of rows) {
    if (row.date < oldest) {
      oldest = row.date;
    }
  }

  postStartingBalance(
    book.db,
    account,
    amount,
    addDays(oldest, -1),
    refused === 0
      ? null
      : `Counts ${refused} line${refused === 1 ? "" : "s"} the bank sent that could not be taken`,
  );
};

export const syncAccounts = Effect.fnUntraced(function* syncAccounts(
  book: Book,
  books: Books["Service"],
  input: BookInput<"sync_bank_accounts">,
) {
  const accounts =
    input.account === undefined
      ? yield* runInBook(books, book, true, () =>
          book.db
            .select({ id: bankLinks.accountId })
            .from(bankLinks)
            .innerJoin(t.accounts, eq(t.accounts.id, bankLinks.accountId))
            .where(eq(t.accounts.closed, false))
            .all()
            .map((row) => row.id),
        )
      : [input.account];

  return yield* pipe(
    accounts,
    Effect.forEach((account) => syncOne(book, books, account, input.force ?? false)),
  );
});
