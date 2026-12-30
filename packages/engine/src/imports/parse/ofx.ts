import { Predicate } from "effect";
import { parseXml } from "./xml.ts";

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

const asArray = (value: unknown): any[] => {
  if (Array.isArray(value)) {
    return value;
  }

  if (value === undefined) {
    return [];
  }

  return [value];
};

const statementTransactions = (data: any): any[] => {
  const ofx = data?.OFX;

  if (ofx?.CREDITCARDMSGSRSV1 !== undefined && ofx?.CREDITCARDMSGSRSV1 !== null) {
    return asArray(ofx.CREDITCARDMSGSRSV1?.CCSTMTTRNRS).flatMap((s) =>
      asArray(s?.CCSTMTRS?.BANKTRANLIST?.STMTTRN),
    );
  }

  if (ofx?.INVSTMTMSGSRSV1 !== undefined && ofx?.INVSTMTMSGSRSV1 !== null) {
    return asArray(ofx.INVSTMTMSGSRSV1?.INVSTMTTRNRS).flatMap((s) =>
      asArray(asArray(s?.INVSTMTRS?.INVTRANLIST?.INVBANKTRAN).flatMap((t) => t?.STMTTRN)),
    );
  }

  return asArray(ofx?.BANKMSGSRSV1?.STMTTRNRS).flatMap((s) =>
    asArray(s?.STMTRS?.BANKTRANLIST?.STMTTRN),
  );
};

const mapTransaction = (stmtTrn: any): OfxTransaction => {
  const posted: string | undefined = stmtTrn.DTPOSTED;

  const date =
    posted !== undefined && /^\d{8}/u.test(posted)
      ? `${posted.slice(0, 4)}-${posted.slice(4, 6)}-${posted.slice(6, 8)}`
      : null;

  return {
    amount: stmtTrn.TRNAMT,
    type: stmtTrn.TRNTYPE,
    fitId: stmtTrn.FITID,
    date,
    name: html2Plain(stmtTrn.NAME),
    memo: html2Plain(stmtTrn.MEMO),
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

  const content = `<OFX>${body}`;
  let parsed: unknown;

  try {
    parsed = parseXml(content, { explicitArray: false, trim: true });
  } catch {
    parsed = parseXml(sgml2Xml(content), { explicitArray: false, trim: true });
  }

  return { headers, transactions: statementTransactions(parsed).map(mapTransaction) };
};

export const parseOfxAmount = (amount: string | undefined): number | null => {
  if (amount === undefined || !Predicate.isString(amount)) {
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

  const parsed = Number.parseFloat(cleaned);

  return Number.isNaN(parsed) ? null : parsed;
};
