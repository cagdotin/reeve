import { Predicate, Schema } from "effect";
import { RawLine } from "./client.ts";
import { dayToInt } from "@reeve/contract/rules";
// @effect-diagnostics-next-line nodeBuiltinImport:off -- Line ids are digested synchronously while a statement maps to rows; Effect's Crypto digest is effectful.
import { createHash } from "node:crypto";
import type { RowToImport } from "../imports/reconcile.ts";
import type { ProviderBalance, ProviderTransaction } from "./client.ts";
import { parseDate } from "../imports/fields.ts";
import { filled } from "../imports/filled.ts";
import { payeeFromText } from "../imports/payee-text.ts";
import type { BankOfLine } from "../imports/payee-text.ts";
import { defined } from "../defined.ts";

const SEPA_PREFIX =
  /^(?:EREF|KREF|MREF|CRED|DBTR|CDTR|SVWZ|SVCL|PURP|RTRN|REJT|REFE|SDVA|INDA|NTAV|ULTC|ULTD|ULTB|ABWA|ABWE|IBAN|BIC|COAM|OAMT|REMI|SQTP|ROC)\+/u;

const MOST_CENTS = 10 ** 13;

const parseCents = (text: string): number | null => {
  const match = /^(?<sign>[+-]?)(?<whole>\d+)(?:\.(?<fraction>\d{1,2})0*)?$/u.exec(text.trim());
  if (match === null) {
    return null;
  }
  const cents =
    Number(match.groups?.whole) * 100 + Number((match.groups?.fraction ?? "").padEnd(2, "0"));
  if (cents > MOST_CENTS) {
    return null;
  }
  return match.groups?.sign === "-" ? -cents : cents;
};

const signed = (line: ProviderTransaction, cents: number) => {
  if (line.credit_debit_indicator === "DBIT") {
    return -Math.abs(cents);
  }
  if (line.credit_debit_indicator === "CRDT") {
    return Math.abs(cents);
  }
  return cents;
};

const isRealDay = (day: string) => parseDate(day, "yyyy mm dd") === day;

const firstRealDay = (...days: readonly (string | null | undefined)[]) =>
  days.map((day) => filled(day)).find((day) => day !== null && isRealDay(day)) ?? null;

const firstDay = (...days: readonly (string | null | undefined)[]) =>
  days.map((day) => filled(day)).find((day) => day !== null) ?? "";

const otherSide = <Name>(
  line: { readonly credit_debit_indicator?: Schema.Json | undefined },
  creditor: Name | null,
  debtor: Name | null,
): Name | null => {
  if (line.credit_debit_indicator === "CRDT") {
    return debtor;
  }
  return line.credit_debit_indicator === "DBIT" ? creditor : (creditor ?? debtor);
};

const isJsonObject = (value: Schema.Json | undefined): value is Schema.JsonObject =>
  Predicate.isObject(value);

const fieldOf = (value: Schema.Json | undefined, name: string): Schema.Json | undefined =>
  isJsonObject(value) ? value[name] : undefined;

export const normalAccountNumber = (text: string | null | undefined): string | null => {
  const normal = text?.replaceAll(/\s+/gu, "").toUpperCase() ?? "";
  return normal === "" ? null : normal;
};

const accountNumberOf = (account: Schema.Json | undefined): string | null => {
  const number = fieldOf(account, "iban") ?? fieldOf(fieldOf(account, "other"), "identification");
  return Predicate.isString(number) ? normalAccountNumber(number) : null;
};

export const counterpartyAccount = (line: Schema.JsonObject): string | null =>
  otherSide(line, accountNumberOf(line.creditor_account), accountNumberOf(line.debtor_account));

const decodeKept = Schema.decodeSync(Schema.fromJsonString(Schema.Struct({ line: RawLine })));

export const counterpartyOfKept = (json: string): string | null =>
  counterpartyAccount(decodeKept(json).line);

type MappedLine =
  | { readonly kind: "row"; readonly row: Omit<RowToImport, "index"> }
  | { readonly kind: "unreadable" }
  | { readonly kind: "other_currency" };

const escapeTags = (text: string) => text.replaceAll("#", "##");

export interface LineContext {
  readonly bank: BankOfLine;
  readonly currency: string | null;
}

export const mapLine = (line: ProviderTransaction, context: LineContext): MappedLine => {
  const date = firstRealDay(line.booking_date, line.value_date, line.transaction_date);
  const cents = parseCents(line.transaction_amount.amount);
  if (date === null || cents === null) {
    return { kind: "unreadable" };
  }
  if (context.currency !== null && line.transaction_amount.currency !== context.currency) {
    return { kind: "other_currency" };
  }
  const remittance = (line.remittance_information ?? [])
    .map((text) => text.replace(SEPA_PREFIX, "").trim())
    .filter((text) => text !== "");
  const named = otherSide(
    line,
    filled(line.creditor?.name?.trim()),
    filled(line.debtor?.name?.trim()),
  );
  const revolut = context.bank.name.toLowerCase().includes("revolut");
  const text = revolut && remittance.length > 1 ? defined(remittance[1]) : remittance.join(" ");
  const payee = named ?? (text === "" ? null : payeeFromText(text, context.bank));
  const notes =
    revolut && named === null && remittance.length > 1
      ? defined(remittance[0])
      : remittance.join(" ");

  return {
    kind: "row",
    row: {
      date,
      amount: signed(line, cents),
      payee,
      importedPayee: payee,
      notes: notes === "" ? null : escapeTags(notes),
      cleared: true,
    },
  };
};

const contentOf = (line: ProviderTransaction, date: string) =>
  JSON.stringify([
    date,
    line.transaction_amount.amount,
    line.transaction_amount.currency,
    line.credit_debit_indicator ?? "",
    line.creditor?.name ?? "",
    line.debtor?.name ?? "",
    line.remittance_information ?? [],
  ]);

const digest = (content: string, length: number) =>
  createHash("sha256").update(content).digest("hex").slice(0, length);

const bookingDay = (line: ProviderTransaction) =>
  line.booking_date ?? line.value_date ?? line.transaction_date ?? "";

const purchaseDay = (line: ProviderTransaction) =>
  firstDay(line.transaction_date, line.value_date, line.booking_date);

const bookingContent = (line: ProviderTransaction) => contentOf(line, bookingDay(line));

const derivedBase = (line: ProviderTransaction) =>
  `derived-${digest(contentOf(line, purchaseDay(line)), 32)}`;

const reusedReferences = (lines: readonly ProviderTransaction[]): ReadonlySet<string> => {
  const contents = new Map<string, string>();
  const reused = new Set<string>();
  for (const line of lines) {
    const reference = filled(line.entry_reference);
    const content = bookingContent(line);
    if (reference !== null && (contents.get(reference) ?? content) !== content) {
      reused.add(reference);
    }
    if (reference !== null) {
      contents.set(reference, content);
    }
  }
  return reused;
};

export const lineIds = (lines: readonly ProviderTransaction[]) => {
  const reused = reusedReferences(lines);
  const repeats = new Map<string, number>();
  return {
    changesWithItsDay: (line: ProviderTransaction): boolean => {
      const reference = filled(line.entry_reference);
      if (isRealDay(firstDay(line.booking_date, line.value_date, line.transaction_date))) {
        return false;
      }
      return reference === null
        ? !isRealDay(purchaseDay(line))
        : reused.has(reference) && !isRealDay(bookingDay(line));
    },
    next: (line: ProviderTransaction): string => {
      const reference = filled(line.entry_reference);
      if (reference === null) {
        const base = derivedBase(line);
        const count = repeats.get(base) ?? 0;
        repeats.set(base, count + 1);
        return count === 0 ? base : `${base}-${count}`;
      }
      return reused.has(reference) ? `${reference}:${digest(bookingContent(line), 16)}` : reference;
    },
  };
};

const BOOKED_TYPES = ["CLBD", "ITBD", "OPBD", "PRCD"];

export const isBookedBalance = (type: string | null) =>
  type !== null && BOOKED_TYPES.includes(type);

export const pickBalance = (
  balances: readonly ProviderBalance[],
  currency: string | null,
): { readonly amount: number; readonly type: string } | null => {
  const usable = balances.filter(
    (balance) => currency === null || balance.balance_amount.currency === currency,
  );
  const chosen =
    BOOKED_TYPES.map((type) => usable.find((balance) => balance.balance_type === type)).find(
      (balance) => balance !== undefined,
    ) ?? usable[0];
  if (chosen === undefined) {
    return null;
  }
  const amount = parseCents(chosen.balance_amount.amount);
  return amount === null ? null : { amount, type: chosen.balance_type };
};

export const lineDay = (row: Omit<RowToImport, "index">) => dayToInt(row.date);
