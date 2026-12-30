import { Predicate } from "effect";
import { leadingNumber } from "../fields.ts";
import { child, childrenOf, parseXml } from "./xml.ts";
import type { XmlValue } from "./xml.ts";

export interface OfxTransaction {
  readonly amount: string | undefined;
  readonly type: string | undefined;
  readonly fitId: string | undefined;
  readonly date: string | null;
  readonly name: string | undefined;
  readonly memo: string | undefined;
}

const sgml2Xml = (sgml: string) =>
  sgml
    .replaceAll("&", "&#038;")
    .replaceAll("&amp;", "&#038;")
    .replaceAll(/>\s+</gu, "><")
    .replaceAll(/\s+</gu, "<")
    .replaceAll(/>\s+/gu, ">")
    .replaceAll(/\.(?=[^<>]*>)/gu, "")
    .replaceAll(/<(?<tag>\w+?)>(?<text>[^<]+)/gu, "<$<tag>>$<text></<added>$<tag>>")
    .replaceAll(/<\/<added>(?<tag>\w+?)>(?:<\/\k<tag>>)?/gu, "</$<tag>>");

export const html2Plain = (value: string | undefined): string | undefined =>
  value
    ?.replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&#39;", "'")
    .replaceAll("&quot;", '"')
    .replaceAll(/&amp;|&#038;/gu, "&");

const inside = (value: XmlValue | null | undefined, ...names: readonly string[]) => {
  let found: XmlValue | null | undefined = value;

  for (const name of names) {
    found = child(found, name);
  }

  return found ?? undefined;
};

const statementTransactions = (data: XmlValue | null): readonly (XmlValue | undefined)[] => {
  const creditCard = inside(data, "OFX", "CREDITCARDMSGSRSV1");

  if (creditCard !== undefined) {
    return childrenOf(child(creditCard, "CCSTMTTRNRS")).flatMap((statement) =>
      childrenOf(inside(statement, "CCSTMTRS", "BANKTRANLIST", "STMTTRN")),
    );
  }

  const investment = inside(data, "OFX", "INVSTMTMSGSRSV1");

  if (investment !== undefined) {
    return childrenOf(child(investment, "INVSTMTTRNRS")).flatMap((statement) =>
      childrenOf(inside(statement, "INVSTMTRS", "INVTRANLIST", "INVBANKTRAN")).flatMap((line) =>
        child(line, "STMTTRN"),
      ),
    );
  }

  return childrenOf(inside(data, "OFX", "BANKMSGSRSV1", "STMTTRNRS")).flatMap((statement) =>
    childrenOf(inside(statement, "STMTRS", "BANKTRANLIST", "STMTTRN")),
  );
};

const textIn = (line: XmlValue | undefined, name: string): string | undefined => {
  const value = child(line, name);

  if (value === undefined || Predicate.isString(value)) {
    return value;
  }

  throw new Error(`${name} holds more than text`);
};

const plainText = (value: XmlValue | undefined): string | undefined =>
  Predicate.isString(value) ? value : undefined;

const mapTransaction = (line: XmlValue | undefined): OfxTransaction => {
  const posted = textIn(line, "DTPOSTED");

  const date =
    posted !== undefined && /^\d{8}/u.test(posted)
      ? `${posted.slice(0, 4)}-${posted.slice(4, 6)}-${posted.slice(6, 8)}`
      : null;

  return {
    amount: textIn(line, "TRNAMT"),
    type: plainText(child(line, "TRNTYPE")),
    fitId: plainText(child(line, "FITID")),
    date,
    name: html2Plain(textIn(line, "NAME")),
    memo: html2Plain(textIn(line, "MEMO")),
  };
};

export const decodeOfxBytes = (bytes: Uint8Array): string => {
  const header = new TextDecoder("latin1").decode(bytes.subarray(0, 2048));

  const encoding = /^ENCODING:(?<encoding>.+)/mu
    .exec(header)
    ?.groups?.encoding?.trim()
    .toUpperCase();

  const charset = /^CHARSET:(?<charset>.+)/mu.exec(header)?.groups?.charset?.trim().toUpperCase();

  if (encoding === "utf-8") {
    return new TextDecoder("utf-8").decode(bytes);
  }

  if (charset === "8859-1") {
    return new TextDecoder("iso-8859-1").decode(bytes);
  }

  if (charset === "1252") {
    return new TextDecoder("windows-1252").decode(bytes);
  }

  return new TextDecoder("utf-8").decode(bytes);
};

const parseBody = (content: string): XmlValue | null => {
  try {
    return parseXml(content, { explicitArray: false, trim: true });
  } catch {
    return parseXml(sgml2Xml(content), { explicitArray: false, trim: true });
  }
};

export const ofx2json = (ofx: string) => {
  const [head = "", body = ""] = ofx.split(/<OFX\s?>/u, 2);
  const headers: Record<string, string | undefined> = {};

  for (const line of head.split(/\r?\n/u)) {
    if (line === "") {
      continue;
    }

    const [key = "", value] = line.split(/:/u, 2);
    headers[key] = value;
  }

  return {
    headers,
    transactions: statementTransactions(parseBody(`<OFX>${body}`)).map(mapTransaction),
  };
};

export const parseOfxAmount = (amount: string | undefined): number | null => {
  if (amount === undefined) {
    return null;
  }

  let cleaned = amount.trim();

  if (cleaned.startsWith("(") && cleaned.endsWith(")")) {
    cleaned = `-${cleaned.slice(1, -1)}`;
  }

  cleaned = cleaned.replaceAll(/[^\d.-]/gu, "");
  const point = cleaned.indexOf(".");

  if (point !== -1) {
    cleaned = `${cleaned.slice(0, point)}.${cleaned.slice(point + 1).replaceAll(".", "")}`;
  }

  if (cleaned === "" || cleaned === "-" || cleaned === ".") {
    return null;
  }

  const parsed = leadingNumber(cleaned);

  return Number.isNaN(parsed) ? null : parsed;
};
