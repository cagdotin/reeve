import { Predicate } from "effect";

export const compareValues = (a: string | number, b: string | number) =>
  Predicate.isNumber(a) && Predicate.isNumber(b)
    ? a - b
    : String(a).localeCompare(String(b), undefined, { sensitivity: "base" });
