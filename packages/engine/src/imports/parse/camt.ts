import { Predicate } from "effect";
import { amountToInteger } from "../amounts.ts";
import { parseDate } from "../fields.ts";
import { filled } from "../filled.ts";
import { child, childrenOf, descendants, parseXml } from "./xml.ts";
import type { XmlValue } from "./xml.ts";

type Field = XmlValue | null;

interface CamtTransaction {
  readonly amount: number | null;
  readonly date: string | null;
  readonly unreadable?: string;
  readonly payee_name: Field;
  readonly imported_payee: Field;
  readonly notes: Field;
  readonly imported_id?: XmlValue;
}

const payeeOf = (details: XmlValue | undefined, isDebit: boolean): Field =>
  descendants(child(child(details, "RltdPties"), isDebit ? "Cdtr" : "Dbtr"), "Nm")[0] ?? null;

const notesOf = (details: XmlValue | undefined): Field => {
  const unstructured = child(child(details, "RmtInf"), "Ustrd");
  return Array.isArray(unstructured) ? unstructured.join(" ") : (unstructured ?? null);
};

const amountOf = (amount: XmlValue | undefined): number | null => {
  const text = filled(child(amount, "_"));
  const number = text === null ? Number.NaN : Number(text);
  return Number.isNaN(number) ? null : number;
};

const dayOf = (date: XmlValue | undefined): string | null =>
  parseDate(filled(child(date, "DtTm")) ?? child(date, "Dt"), "yyyy mm dd");

const decodeAs = (encoding: string, content: Uint8Array): string | null => {
  try {
    return new TextDecoder(encoding).decode(content);
  } catch {
    return null;
  }
};

export const decodeXmlBytes = (content: Uint8Array): string => {
  const header = new TextDecoder("latin1").decode(content.subarray(0, 500));
  const declared = /encoding\s*=\s*["'](?<encoding>[^"']+)["']/iu.exec(header)?.groups?.encoding;
  const decoded =
    declared === undefined || /^utf-?8$/iu.test(declared) ? null : decodeAs(declared, content);
  return decoded ?? new TextDecoder("utf-8").decode(content);
};

const includesText = (payee: Field, notes: Field) =>
  Predicate.isString(payee) && Predicate.isString(notes) && payee.includes(notes);

const textsOf = (entry: XmlValue, details: XmlValue | undefined, isDebit: boolean) => {
  const information = filled(child(entry, "AddtlNtryInf"));
  const payee = payeeOf(details, isDebit) ?? information;
  const described = filled(notesOf(details)) ?? (information === payee ? null : information);
  const notes = described ?? (filled(payee) === null ? filled(child(entry, "NtryRef")) : null);
  return { payee, notes: includesText(payee, notes) ? null : notes };
};

const signOf = (entry: XmlValue): 1 | -1 | null => {
  const direction = child(entry, "CdtDbtInd");
  if (direction === "DBIT") {
    return -1;
  }
  return direction === "CRDT" ? 1 : null;
};

const partsOf = (details: readonly XmlValue[], total: number | null) => {
  const parts = details.flatMap((each) => {
    const amount = amountOf(descendants(each, "Amt")[0]);
    return amount === null ? [] : [{ details: each, amount }];
  });
  const sum = parts.reduce((all, { amount }) => all + amountToInteger(amount), 0);
  const isWhole =
    parts.length === details.length && (total === null || sum === amountToInteger(total));
  return details.length > 1 && isWhole ? parts : null;
};

const nameOf = (entry: XmlValue, date: string | null, amount: number | null, payee: Field) =>
  [date, amount, payee, child(entry, "AcctSvcrRef"), child(entry, "NtryRef")]
    .filter((each) => Predicate.isNumber(each) || (Predicate.isString(each) && each !== ""))
    .join(", ") || "empty";

const transactionsOf = (entry: XmlValue): CamtTransaction[] => {
  const sign = signOf(entry);
  const isDebit = sign === -1;
  const date = dayOf(child(entry, "ValDt")) ?? dayOf(child(entry, "BookgDt"));
  const amount = amountOf(child(entry, "Amt"));
  const details = childrenOf(child(child(entry, "NtryDtls"), "TxDtls"));
  const parts = partsOf(details, amount);
  const { payee, notes } = textsOf(entry, details.length === 1 ? details[0] : undefined, isDebit);
  const missing = [
    ...(date === null ? ["its day"] : []),
    ...(sign === null ? ["whether it is a credit or a debit"] : []),
    ...(amount === null && parts === null ? ["its amount"] : []),
  ];
  if (sign === null || missing.length > 0) {
    const unreadable = `The entry (${nameOf(entry, date, amount, payee)}) does not say ${missing.join(" or ")}`;
    return [{ amount: null, date, payee_name: payee, imported_payee: payee, notes, unreadable }];
  }
  if (parts !== null) {
    return parts.map((part) => {
      const name = payeeOf(part.details, isDebit);
      return {
        amount: sign * part.amount,
        date,
        payee_name: name,
        imported_payee: name,
        notes: notesOf(part.details),
      };
    });
  }
  const id = filled(child(entry, "AcctSvcrRef"));
  return [
    {
      amount: amount === null ? null : sign * amount,
      date,
      payee_name: payee,
      imported_payee: payee,
      notes,
      ...(id !== null && { imported_id: id }),
    },
  ];
};

export const xmlCamt2json = (content: string): CamtTransaction[] =>
  descendants(parseXml(content, { explicitArray: false }), "Ntry").flatMap(transactionsOf);
