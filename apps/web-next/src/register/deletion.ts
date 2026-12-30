import type { Book, Transaction } from "@reeve/contract";
import type { BankLink } from "@reeve/contract/catalog";
import { daysBetween } from "@reeve/contract/rules";
import { Schema } from "effect";
import { day, money } from "#books/format";
import { plural } from "#components/plural";

export const COPY_DAYS = 7;

const HandEnteredCopySchema = Schema.Struct({
  keep: Schema.String,
  drop: Schema.String,
  payee: Schema.NullOr(Schema.String),
  date: Schema.String,
});

export type HandEnteredCopy = typeof HandEnteredCopySchema.Type;

export const DeletionSchema = Schema.Struct({
  ids: Schema.Array(Schema.String),
  reconciled: Schema.Finite,
  fromBank: Schema.Finite,
  gaps: Schema.Array(
    Schema.Struct({ name: Schema.String, bank: Schema.String, total: Schema.Finite }),
  ),
  copy: Schema.NullOr(HandEnteredCopySchema),
});

export type Deletion = typeof DeletionSchema.Type;

export interface BankLine {
  readonly transaction: Transaction;
  readonly link: BankLink;
  readonly amount: number;
}

export const bankLines = (
  transactions: readonly Transaction[],
  links: readonly BankLink[],
): readonly BankLine[] =>
  transactions.flatMap((transaction) =>
    transaction.postings.flatMap(({ accountId, amount, importedId }) => {
      const link = links.find(({ account }) => account === accountId);

      return importedId === null || link === undefined ? [] : [{ transaction, link, amount }];
    }),
  );

export const deletionOf = (
  transactions: readonly Transaction[],
  lines: readonly BankLine[],
  copy: HandEnteredCopy | null,
): Deletion => ({
  ids: transactions.map(({ id }) => id),
  reconciled: transactions.filter(({ postings }) => postings.some(({ reconciled }) => reconciled))
    .length,
  fromBank: new Set(lines.map(({ transaction }) => transaction.id)).size,
  gaps: [...Map.groupBy(lines, ({ link }) => link).entries()].map(([link, each]) => ({
    name: link.accountName,
    bank: link.bank,
    total: each.reduce((sum, { amount }) => sum + amount, 0),
  })),
  copy,
});

export const copyOf = (
  line: BankLine,
  candidates: readonly Transaction[],
): HandEnteredCopy | null => {
  const { amount, link, transaction } = line;
  const apart = ({ date }: Transaction) => Math.abs(daysBetween(date, transaction.date));

  const [copy] = candidates
    .filter(
      ({ id, postings }) =>
        id !== transaction.id &&
        postings.some(
          (posting) =>
            posting.accountId === link.account &&
            posting.amount === amount &&
            posting.importedId === null,
        ),
    )
    .toSorted((a, b) => apart(a) - apart(b));

  return copy === undefined
    ? null
    : { keep: copy.id, drop: transaction.id, payee: copy.payee, date: copy.date };
};

export const needsConfirming = ({ fromBank, reconciled }: Deletion): boolean =>
  reconciled > 0 || fromBank > 0;

export const deletionTitle = ({ fromBank, ids, reconciled }: Deletion): string => {
  if (fromBank === 0) {
    return `Delete ${reconciled === 1 ? "a reconciled transaction" : "reconciled transactions"}?`;
  }

  return ids.length === 1
    ? "Delete a transaction from the bank?"
    : `Delete ${plural(ids.length, "transaction")}?`;
};

const origin = ({ fromBank, gaps, ids }: Deletion): string =>
  ids.length === 1
    ? `It came from ${gaps[0]?.bank ?? "the bank"}, so deleting it does not undo the payment.`
    : `${fromBank} of the ${ids.length} came from the bank, so deleting does not undo ${fromBank === 1 ? "that payment" : "those payments"}.`;

export const deletionWords = (book: Book, deletion: Deletion): readonly string[] => {
  const { copy, fromBank, gaps, reconciled } = deletion;

  return [
    ...(fromBank === 0
      ? []
      : [
          [
            origin(deletion),
            ...gaps.map(
              ({ name, total }) => `${name} will be ${money(book, -total)} off the bank.`,
            ),
          ].join(" "),
        ]),
    ...(copy === null
      ? []
      : [
          `It looks like ${copy.payee ?? "a transaction"} on ${day(book, copy.date)}, entered by hand. Merge them to keep yours with the bank's line.`,
        ]),
    ...(fromBank === 0
      ? []
      : [
          `If ${fromBank === 1 ? "it is" : "they are"} in the wrong place, change the category or make a transfer instead. Left out… in Settings → Banks brings a deleted line back.`,
        ]),
    ...(reconciled === 0
      ? []
      : [
          `${reconciled === 1 ? "One of these transactions is" : `${reconciled} of these transactions are`} reconciled. Deleting changes a balance you already agreed with your statement.`,
        ]),
  ];
};
