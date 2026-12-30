import { PAYEE_PROFILES } from "./payee-profiles.ts";
import type { PayeeProfile } from "./payee-profiles.ts";

export interface BankOfLine {
  readonly name: string;
  readonly country: string;
}

const FEE_TAIL = /\s+(?:SPESEN|KURS|GEB(?:Ü|UE)HR|FEE|EXCHANGE RATE)\b.*$/iu;

const NOISE: readonly RegExp[] = [
  FEE_TAIL,
  /\b\d{4}-\d{2}-\d{2}(?:[ T]\d{2}:\d{2}(?::\d{2})?)?\b/gu,
  /\b\d{1,2}[./-]\d{1,2}(?:[./-]\d{2,4})?\.?(?:[ /]\d{1,2}:\d{2}(?::\d{2})?)?/gu,
  /\b\d{1,2}:\d{2}(?::\d{2})?\b/gu,
  /\b\d+[.,]\d{2}\s+[A-Z]{3}\b/gu,
  /(?:X{2,}|\*{2,})\d{2,4}\b|\bCB\*\d+/gu,
  /\b\d{4,}\b/gu,
  /\*{2,}/gu,
];

const HAS_LETTER = /\p{L}/u;

export const withoutNoise = (text: string): string => {
  let rest = text;

  for (const pattern of NOISE) {
    rest = rest.replace(pattern, " ");
  }

  const cleaned = rest.replaceAll(/\s+/gu, " ").replaceAll(/^[\s.,:;/*-]+|[\s.,:;/-]+$/gu, "");

  return HAS_LETTER.test(cleaned) ? cleaned : text.trim();
};

const NAME_LENGTH = 22;

export const descriptorName = (descriptor: string): string => {
  const words = descriptor
    .replace(FEE_TAIL, "")
    .replace(/\s+\d{3}$/u, "")
    .replace(/\s+\d[\d -]*$/u, "")
    .split(/\s+/u)
    .filter((word) => word !== "");

  const named = words.length > 1 ? words.slice(0, -1) : words;
  const kept: string[] = [];

  for (const word of named) {
    const next = [...kept, word].join(" ");

    if (kept.length > 0 && next.length > NAME_LENGTH) {
      break;
    }

    kept.push(word);
  }

  return kept.join(" ");
};

const appliesTo = (profile: PayeeProfile, bank: BankOfLine) =>
  profile.countries.includes(bank.country.toUpperCase()) &&
  (profile.banks === undefined || profile.banks.test(bank.name));

export const profilePayee = (text: string, profiles: readonly PayeeProfile[]): string | null => {
  for (const profile of profiles) {
    for (const line of profile.lines) {
      const match = line.pattern.exec(text);

      if (match === null) {
        continue;
      }

      if (line.payee !== undefined) {
        return line.payee;
      }

      const { payee, descriptor } = match.groups ?? {};

      if (descriptor !== undefined && descriptor.trim() !== "") {
        return descriptorName(descriptor);
      }

      if (payee !== undefined && payee.trim() !== "") {
        return payee.trim();
      }
    }
  }

  return null;
};

export const payeeFromText = (text: string, bank: BankOfLine | null): string => {
  const profiles =
    bank === null ? PAYEE_PROFILES : PAYEE_PROFILES.filter((profile) => appliesTo(profile, bank));

  return withoutNoise(profilePayee(text, profiles) ?? text);
};
