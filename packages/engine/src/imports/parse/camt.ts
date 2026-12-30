import { Predicate } from "effect";
import { filled } from "../filled.ts";
import { child, childrenOf, descendants, parseXml } from "./xml.ts";
import type { XmlValue } from "./xml.ts";

type Field = XmlValue | null;

export interface CamtTransaction {
  readonly amount: number;
  readonly date: XmlValue;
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

const numberOrNull = (value: XmlValue | undefined): number | null => {
  const number = Number(value);

  return Number.isNaN(number) ? null : number;
};

const dayOf = (date: XmlValue | undefined): Field => {
  if (Predicate.isString(date)) {
    throw new TypeError(`Cannot use 'in' operator to search for 'DtTm' in ${date}`);
  }

  const time = child(date, "DtTm");

  return time === undefined ? (child(date, "Dt") ?? null) : String(time).slice(0, 10);
};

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

const signed = (value: number | null, isDebit: boolean) => {
  if (!isDebit) {
    return value;
  }

  return value === null ? 0 : -value;
};

const transactionsOf = (entry: XmlValue): CamtTransaction[] => {
  const isDebit = child(entry, "CdtDbtInd") === "DBIT";
  const date = dayOf(child(entry, "ValDt")) ?? dayOf(child(entry, "BookgDt"));
  const details = child(child(entry, "NtryDtls"), "TxDtls");

  if (date === null) {
    return [];
  }

  if (Array.isArray(details)) {
    return childrenOf(details).flatMap((each) => {
      const amount = signed(numberOrNull(child(descendants(each, "Amt")[0], "_")), isDebit);
      const payee = payeeOf(each, isDebit);

      return amount === null
        ? []
        : [{ amount, date, payee_name: payee, imported_payee: payee, notes: notesOf(each) }];
    });
  }

  const amount = signed(numberOrNull(child(child(entry, "Amt"), "_")), isDebit);

  if (amount === null) {
    return [];
  }

  const { payee, notes } = textsOf(entry, details, isDebit);
  const transaction = { amount, date, payee_name: payee, imported_payee: payee, notes };
  const id = filled(child(entry, "AcctSvcrRef"));

  return [id === null ? transaction : { ...transaction, imported_id: id }];
};

export const xmlCamt2json = (content: string): CamtTransaction[] =>
  descendants(parseXml(content, { explicitArray: false }), "Ntry").flatMap(transactionsOf);
