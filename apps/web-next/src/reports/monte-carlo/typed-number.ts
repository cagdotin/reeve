import { hundredths } from "../labels.ts";

export interface NumberRule {
  readonly value: number | null;
  readonly scale?: number | undefined;
  readonly min?: number | undefined;
  readonly max?: number | undefined;
  readonly nullable?: boolean | undefined;
  readonly whole?: boolean | undefined;
}

export const shownNumber = ({ scale = 1, value }: NumberRule): string =>
  value === null ? "" : String(hundredths(value * scale));

export const typedNumber = (typed: string, rule: NumberRule): number | null => {
  const { max = Infinity, min = -Infinity, nullable = false, scale = 1, value, whole } = rule;
  const text = typed.trim();

  if (text === shownNumber(rule)) {
    return value;
  }

  if (text === "") {
    return nullable ? null : value;
  }

  const number = Number(text);

  if (!Number.isFinite(number)) {
    return value;
  }

  const clamped = Math.min(max, Math.max(min, number)) / scale;

  return whole === true ? Math.round(clamped) : clamped;
};
