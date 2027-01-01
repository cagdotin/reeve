import type { BankError } from "@reeve/contract";
import type { BankLinkStatus, BankSyncResult } from "@reeve/contract/catalog";
import { addDays, dayToInt, intToDay, today } from "@reeve/contract/rules";
import { and, asc, eq, inArray, isNull, lt, notInArray, sql, sum } from "drizzle-orm";
import { DateTime, Effect, Option, pipe, Result, Schema } from "effect";
import type { Book } from "../book.ts";
import type { Books } from "../books.ts";
import * as t from "../db/schema.ts";
import { homeOfBook } from "../home.ts";
import { importRows } from "../imports/reconcile.ts";
import type { RowToImport } from "../imports/reconcile.ts";
import type { ImportResult } from "../imports/types.ts";
import { postStartingBalance } from "../ledger/accounts.ts";
import { inTransaction } from "../db/open.ts";
import { failure, inTurn, runInBook, runQuietly } from "../run-in-book.ts";
import type { DomainError } from "../run-in-book.ts";
import { recordAuthor } from "../step-authors.ts";
import { bankClient, ProviderTransaction } from "./client.ts";
import type { FetchedLine } from "./client.ts";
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
import { doubtsOf } from "./doubts.ts";
import { missedAfter, missedMessage, plainReach, reachOf } from "./gaps.ts";
import type { Reach } from "./gaps.ts";

const FETCHES_PER_DAY = 4;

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
      readonly reach: Reach;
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
    reach: reachOf(book, link),
  };
};

const noPosting = (book: Book, account: string) =>
  book.db
    .select({ id: t.postings.id })
    .from(t.postings)
    .where(eq(t.postings.accountId, account))
    .limit(1)
    .get() === undefined;

const onlyBankLines = (book: Book, account: string) =>
  book.db
    .select({ id: t.postings.id })
    .from(t.postings)
    .leftJoin(
      t.seenImports,
      and(
        eq(t.seenImports.accountId, t.postings.accountId),
        eq(t.seenImports.importedId, t.postings.importedId),
      ),
    )
    .where(and(eq(t.postings.accountId, account), isNull(t.seenImports.line)))
    .limit(1)
    .get() === undefined;

type Start = "none" | "waits" | "set" | "gave up";

const NO_START =
  "The bank gave no balance of booked money, so the account has no starting balance and its balance is off. The next fetch that gets one sets it, as long as the account holds only the bank's own lines";

const GAVE_UP =
  "The account has no starting balance, and reeve cannot work it out: it holds transactions the bank did not send, or the bank left out days. Compare its balance with the bank's and add the difference by hand, dated before the first transaction";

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
      .set({ line: outcome.status === "new" ? { ...row.kept, added: true } : row.kept })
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

const LEFT_OUT_KEPT = 100;

const keepLeftOut = (book: Book, account: string, lines: readonly t.LeftOutLine[]) => {
  for (const line of lines) {
    book.db
      .insert(t.leftOutLines)
      .values({ accountId: account, line, firstSeenAt: nowMillis() })
      .onConflictDoNothing()
      .run();
  }
  const newest = book.db
    .select({ rowid: sql`rowid` })
    .from(t.leftOutLines)
    .where(eq(t.leftOutLines.accountId, account))
    .orderBy(sql`rowid DESC`)
    .limit(LEFT_OUT_KEPT);
  book.db
    .delete(t.leftOutLines)
    .where(and(eq(t.leftOutLines.accountId, account), notInArray(sql`rowid`, newest)))
    .run();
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
  runQuietly(books, book, (current) => {
    setLink(current, link.accountId, {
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

const takesUnseen = (
  book: Book,
  account: string,
  rows: readonly BankRow[],
  result: ImportResult,
) => {
  const ids = result.rows.flatMap(({ index, status, transactionId }) =>
    status === "duplicate" && transactionId !== null ? [defined(rows[index]).importedId] : [],
  );
  const seen = book.db
    .select({ id: t.seenImports.importedId })
    .from(t.seenImports)
    .where(eq(t.seenImports.accountId, account))
    .all();
  const known = new Set(seen.map(({ id }) => id));
  return ids.some((id) => !known.has(id));
};

const syncOne = Effect.fnUntraced(function* syncOne(
  book: Book,
  books: Books["Service"],
  account: string,
  force: boolean,
): Effect.fn.Return<BankSyncResult, DomainError> {
  const now = nowMillis();
  const claimed = yield* runQuietly(books, book, (current) => claim(current, account, force, now));
  if (claimed.kind === "refused") {
    return claimed.result;
  }
  const { link, bank, first, reach } = claimed;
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
  const linesOf = ({ from, longest }: Reach) =>
    client.transactions({
      account: link.providerAccountId,
      from: intToDay(from),
      to: today(),
      longest,
    });
  const fetched = yield* Effect.result(
    Effect.all({
      lines: linesOf(reach).pipe(
        Effect.catch((error) =>
          reach.after !== null && statusOfError(error) === "failed"
            ? linesOf(plainReach(link, reach))
            : Effect.fail(error),
        ),
      ),
      balances: client.balances(link.providerAccountId).pipe(Effect.orElseSucceed(() => null)),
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
    const missed = missedAfter(reach, link, rows.map(lineDay));
    const balance = pickBalance(balances ?? [], link.currency);
    const options = { reconcile: true, titleCase: true, linked: true };
    const save = (current: Book) => {
      const preview = importRows(current, account, rows, { ...options, dryRun: true });
      const previewOf = (status: string) => countOf(preview.rows, status);
      const waits = first || link.awaitsStart;
      const isWhole = missed.missedFrom === null;
      const startingFrom =
        waits && isWhole && balance !== null && isBookedBalance(balance.type) ? balance : null;
      const waitsStill = () => waits && (!first || noPosting(current, account));
      const startOf = (waiting: boolean): Start => {
        if (!waiting) {
          return "none";
        }
        const isKnowable =
          isWhole && (first || balances === null || onlyBankLines(current, account));
        if (!isKnowable) {
          return "gave up";
        }
        return startingFrom === null ? "waits" : "set";
      };
      const writes =
        previewOf("new") + previewOf("update") > 0 ||
        startingFrom !== null ||
        takesUnseen(current, account, rows, preview);
      const finish = (result: Pick<ImportResult, "rows">, start: Start) => {
        const conflicts = countOf(result.rows, "conflict") + leftOut.length;
        keepLeftOut(current, account, leftOut);
        const reason = `${conflicts} line${conflicts === 1 ? "" : "s"} from the bank could not be taken: an id came back with another amount, or the line was unreadable or in another currency`;
        const startsOff =
          start === "set"
            ? ". The starting balance counts what was left out, so correct it if that comes in later"
            : "";
        const problems = [
          ...(conflicts > 0 ? [`${reason}${startsOff}`] : []),
          ...(start === "waits" ? [NO_START] : []),
          ...(start === "gave up" ? [GAVE_UP] : []),
          ...missedMessage(missed),
          ...doubtsOf(current, account, link.historyStart),
        ];
        const message = problems.length > 0 ? problems.join(". ") : null;
        const status: BankLinkStatus = message === null ? "ok" : "attention";

        const synced = {
          syncStartedAt: null,
          retryAfter: null,
          status,
          statusMessage: message,
          lastSyncedAt: nowMillis(),
          awaitsStart: start === "waits",
          ...missed,
        };

        setLink(
          current,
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

      return writes
        ? inTransaction(
            current.client,
            () => {
              const waiting = waitsStill();
              const result = importRows(current, account, rows, { ...options, dryRun: false });
              keepLines(current, account, rows, result);
              const start = startOf(waiting);
              if (start === "set" && startingFrom !== null) {
                addStartingBalance(current, account, rows, startingFrom.amount, leftOut.length);
              }
              return { result, ...finish(result, start) };
            },
            { onStep: recordAuthor(current) },
          )
        : inTransaction(
            current.client,
            () => {
              const waiting = waitsStill();
              keepLines(current, account, rows, preview);
              return { result: preview, ...finish(preview, startOf(waiting)) };
            },
            { record: false },
          );
    };
    const applied = yield* inTurn(books, book.id, (current) =>
      Effect.try({ try: () => save(current), catch: failure }),
    );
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
  const earliest = book.db
    .select({ day: t.transactions.date })
    .from(t.postings)
    .innerJoin(t.transactions, eq(t.transactions.id, t.postings.transactionId))
    .where(and(eq(t.postings.accountId, account), lt(t.transactions.date, dayToInt(today()))))
    .orderBy(asc(t.transactions.date))
    .limit(1)
    .get();
  let oldest = earliest === undefined ? today() : intToDay(earliest.day);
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
      ? yield* runInBook(books, book, true, (current) =>
          current.db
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
