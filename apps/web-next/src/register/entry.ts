import type { Book, RegisterRow } from "@reeve/contract";
import { Schema, Struct } from "effect";
import { exactMatch } from "@reeve/ui-next/choice";
import type { Choice } from "@reeve/ui-next/choice";
import { money, parseMoney } from "#books/format";
import { otherSide } from "#figures/records";
import { categoryIn, SPLIT, SPLIT_LABEL, transferIn } from "./choices.ts";

const LineSchema = Schema.Struct({
  key: Schema.Finite,
  counterpart: Schema.String,
  amount: Schema.String,
  memo: Schema.String,
});

export type Line = typeof LineSchema.Type;

export const LineChangeSchema = LineSchema.mapFields(Struct.map(Schema.optionalKey));

export type LineChange = typeof LineChangeSchema.Type;

export const EntryDraftSchema = Schema.Struct({
  account: Schema.String,
  date: Schema.String,
  payee: Schema.String,
  notes: Schema.String,
  cleared: Schema.Boolean,
  counterpart: Schema.String,
  payment: Schema.String,
  deposit: Schema.String,
  lines: Schema.Array(LineSchema),
});

export type EntryDraft = typeof EntryDraftSchema.Type;

export const EntryChangeSchema = EntryDraftSchema.mapFields(Struct.map(Schema.optionalKey));

export type EntryChange = typeof EntryChangeSchema.Type;

export const isSameDraft = Schema.toEquivalence(EntryDraftSchema);

const counterpartLabel = (row: RegisterRow): string =>
  row.counterpart.kind === "split" ? SPLIT_LABEL : (otherSide(row) ?? "");

const lineLabel = ({ kind, name }: RegisterRow["splits"][number]): string => {
  if (kind === "uncategorized") {
    return "";
  }

  return kind === "transfer" ? `Transfer: ${name}` : name;
};

const positive = (book: Book, amount: number): string => (amount > 0 ? money(book, amount) : "");

export interface EntryStart {
  readonly book: Book;
  readonly row: RegisterRow | null;
  readonly account: string;
  readonly today: string;
}

export const draftFrom = ({ account, book, row, today }: EntryStart): EntryDraft => {
  if (row === null) {
    return {
      account,
      date: today,
      payee: "",
      notes: "",
      cleared: false,
      counterpart: "",
      payment: "",
      deposit: "",
      lines: [],
    };
  }

  return {
    account,
    date: row.date,
    payee: row.payee ?? "",
    notes: row.notes ?? "",
    cleared: row.cleared,
    counterpart: counterpartLabel(row),
    payment: positive(book, -row.amount),
    deposit: positive(book, row.amount),
    lines:
      row.counterpart.kind === "split"
        ? row.splits.map((line, key) => ({
            key,
            counterpart: lineLabel(line),
            amount: money(book, line.amount),
            memo: line.memo ?? "",
          }))
        : [],
  };
};

export const changed = (draft: EntryDraft, change: EntryChange): EntryDraft => {
  const next = { ...draft, ...change };

  if (change.payment !== undefined && change.payment !== "") {
    return { ...next, deposit: "" };
  }

  return change.deposit !== undefined && change.deposit !== "" ? { ...next, payment: "" } : next;
};

export const withLine = (draft: EntryDraft, key: number, change: LineChange): EntryDraft => ({
  ...draft,
  lines: draft.lines.map((line) => (line.key === key ? { ...line, ...change } : line)),
});

export const withoutLine = (draft: EntryDraft, key: number): EntryDraft => ({
  ...draft,
  lines: draft.lines.filter((line) => line.key !== key),
});

export const isSplit = (draft: EntryDraft): boolean =>
  draft.counterpart.trim().toLowerCase() === SPLIT_LABEL.toLowerCase();

export const totalOf = (
  { deposit, payment }: Pick<EntryDraft, "deposit" | "payment">,
  book: Book,
): number | null => {
  const out = payment.trim() === "" ? 0 : parseMoney(book, payment);
  const into = deposit.trim() === "" ? 0 : parseMoney(book, deposit);

  return out === null || into === null ? null : into - out;
};

const lineSum = (lines: readonly Line[], book: Book): number =>
  lines.reduce((sum, { amount }) => sum + (parseMoney(book, amount) ?? 0), 0);

export const leftToSplit = (draft: EntryDraft, book: Book): number | null => {
  const total = totalOf(draft, book);

  return total === null ? null : total - lineSum(draft.lines, book);
};

export const withNewLine = (draft: EntryDraft, book: Book): EntryDraft => {
  const left = leftToSplit(draft, book);

  return {
    ...draft,
    lines: [
      ...draft.lines,
      {
        key: Math.max(-1, ...draft.lines.map(({ key }) => key)) + 1,
        counterpart: "",
        amount: left === null ? "" : money(book, left),
        memo: "",
      },
    ],
  };
};

export const splitUp = (draft: EntryDraft, book: Book): EntryDraft => {
  const total = totalOf(draft, book);
  const { counterpart, lines } = draft;

  return {
    ...draft,
    counterpart: SPLIT_LABEL,
    lines:
      lines.length > 0
        ? lines
        : [{ key: 0, counterpart, amount: total === null ? "" : money(book, total), memo: "" }],
  };
};

interface Target {
  readonly category: string | null;
  readonly transferAccount: string | null;
}

const UNSORTED: Target = { category: null, transferAccount: null };

const targetOf = (text: string, choices: readonly Choice[]): Target | null => {
  if (text.trim() === "") {
    return UNSORTED;
  }

  const value = exactMatch(choices, text)?.value;

  return value === undefined || value === SPLIT
    ? null
    : { category: categoryIn(value), transferAccount: transferIn(value) };
};

interface EntryLine extends Target {
  readonly amount: number;
  readonly memo: string | null;
}

interface EntryValue extends Target {
  readonly account: string;
  readonly date: string;
  readonly payee: string | null;
  readonly notes: string | null;
  readonly amount: number;
  readonly cleared: boolean;
  readonly splits: readonly EntryLine[] | null;
}

export type EntryPlan =
  | { readonly kind: "refuse"; readonly reason: string }
  | { readonly kind: "save"; readonly value: EntryValue };

const refuse = (reason: string): EntryPlan => ({ kind: "refuse", reason });

const unknown = (text: string) => refuse(`No category or account "${text}"`);

const textOrNull = (text: string): string | null => (text.trim() === "" ? null : text.trim());

export interface EntryQuestion {
  readonly draft: EntryDraft;
  readonly owner: string | undefined;
  readonly choices: readonly Choice[];
  readonly book: Book;
}

export const planEntry = ({ book, choices, draft, owner }: EntryQuestion): EntryPlan => {
  const amount = totalOf(draft, book);

  if (owner === undefined) {
    return refuse("Choose the account");
  }

  if (amount === null) {
    return refuse("The amount is not a number");
  }

  const base = {
    account: owner,
    date: draft.date,
    payee: textOrNull(draft.payee),
    notes: textOrNull(draft.notes),
    amount,
    cleared: draft.cleared,
  };

  if (!isSplit(draft)) {
    const target = targetOf(draft.counterpart, choices);

    return target === null
      ? unknown(draft.counterpart)
      : { kind: "save", value: { ...base, ...target, splits: null } };
  }

  const splits: EntryLine[] = [];

  for (const line of draft.lines) {
    const target = targetOf(line.counterpart, choices);
    const value = parseMoney(book, line.amount);

    if (target === null) {
      return unknown(line.counterpart);
    }

    if (value === null) {
      return refuse(`"${line.amount}" is not an amount`);
    }

    splits.push({ ...target, amount: value, memo: textOrNull(line.memo) });
  }

  if (splits.length === 0) {
    return refuse("Add split lines");
  }

  const sum = lineSum(draft.lines, book);

  return sum === amount
    ? { kind: "save", value: { ...base, ...UNSORTED, splits } }
    : refuse(`The split lines add up to ${money(book, sum)}, not ${money(book, amount)}`);
};

const counterparts = ({ category, splits, transferAccount }: EntryValue) => {
  if (splits !== null) {
    return { splits };
  }

  if (transferAccount !== null) {
    return { transferAccount };
  }

  return category === null ? {} : { category };
};

export const createInput = (value: EntryValue) => {
  const { category: _category, splits: _splits, transferAccount: _transfer, ...base } = value;

  return { ...base, ...counterparts(value) };
};

export const updateInput = ({ category, splits, transferAccount, ...base }: EntryValue) =>
  splits === null ? { ...base, category, transferAccount } : { ...base, splits };
