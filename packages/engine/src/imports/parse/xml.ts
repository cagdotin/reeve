import { Predicate } from "effect";
import { Parser } from "xml2js";
import type { ParserOptions } from "xml2js";

export type XmlValue = string | readonly XmlValue[] | XmlElement;

export interface XmlElement {
  readonly [name: string]: XmlValue;
}

const isXmlValue = (value: unknown): value is XmlValue =>
  Predicate.isString(value) ||
  (Predicate.isObjectOrArray(value) && Object.values(value).every(isXmlValue));

const isXmlList = (value: XmlValue): value is readonly XmlValue[] => Array.isArray(value);

export const child = (value: XmlValue | null | undefined, name: string): XmlValue | undefined =>
  value === undefined || value === null || Predicate.isString(value) || isXmlList(value)
    ? undefined
    : value[name];

export const childrenOf = (value: XmlValue | undefined): readonly XmlValue[] => {
  if (value === undefined) {
    return [];
  }

  return isXmlList(value) ? value : [value];
};

export const descendants = (value: XmlValue | null | undefined, name: string): XmlValue[] => {
  if (value === undefined || value === null || Predicate.isString(value)) {
    return [];
  }

  return Object.entries(value).flatMap(([key, inner]) => [
    ...(key === name ? childrenOf(inner) : []),
    ...descendants(inner, name),
  ]);
};

interface ParserAnswer {
  readonly cause: Error | null;
  readonly root: unknown;
}

export const parseXml = (text: string, options: ParserOptions): XmlValue | null => {
  const answers: ParserAnswer[] = [];
  new Parser({ ...options, async: false }).parseString(text, (cause, root) => {
    answers.push({ cause, root });
  });

  const [first] = answers;

  if (first === undefined) {
    throw new Error("The XML parser did not finish");
  }

  if (first.cause !== null) {
    throw first.cause;
  }

  if (first.root !== null && !isXmlValue(first.root)) {
    throw new Error("The XML parser gave something other than elements and text");
  }

  return first.root;
};
