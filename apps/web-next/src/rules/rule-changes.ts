import type { RuleChange } from "@reeve/contract/catalog";
import { Predicate } from "effect";
import { fieldLabel } from "./model.ts";

type Format = (amount: number) => string;

const valueText = (
  field: RuleChange["field"],
  value: RuleChange["from"],
  format: Format,
): string => {
  if (value === null || value === "") {
    return "none";
  }

  if (field === "amount" && Predicate.isNumber(value)) {
    return format(value);
  }

  if (field === "cleared") {
    return value === true ? "cleared" : "not cleared";
  }

  return String(value);
};

export const changeText = ({ field, from, to }: RuleChange, format: Format): string => {
  if (field === "split") {
    return "Split into lines";
  }

  if (field === "deleted") {
    return "Deleted";
  }

  const label = field === "schedule" ? "Schedule" : fieldLabel(field);

  return `${label}: ${valueText(field, from, format)} → ${valueText(field, to, format)}`;
};
