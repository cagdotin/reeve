import { BookSettings } from "@reeve/contract";
import type { BookSettings as Settings } from "@reeve/contract";
import { formatAmount } from "@reeve/contract/rules";
import { Schema } from "effect";

const { fields } = BookSettings;

export const SettingsChangeSchema = Schema.Struct({
  name: Schema.optionalKey(fields.name),
  currency: Schema.optionalKey(fields.currency),
  budgetType: Schema.optionalKey(fields.budgetType),
  numberFormat: Schema.optionalKey(fields.numberFormat),
  dateFormat: Schema.optionalKey(fields.dateFormat),
  firstDayOfWeek: Schema.optionalKey(fields.firstDayOfWeek),
  hideFraction: Schema.optionalKey(fields.hideFraction),
  categoryDepth: Schema.optionalKey(fields.categoryDepth),
  autoApplyReceipts: Schema.optionalKey(fields.autoApplyReceipts),
  bankAutoSync: Schema.optionalKey(fields.bankAutoSync),
});

export type SettingsChange = typeof SettingsChangeSchema.Type;

interface SettingChoice {
  readonly value: string;
  readonly label: string;
  readonly change: SettingsChange;
}

export const BUDGET_TYPES: readonly SettingChoice[] = [
  { value: "envelope", label: "Envelope budgeting", change: { budgetType: "envelope" } },
  { value: "tracking", label: "Tracking budgeting", change: { budgetType: "tracking" } },
];

export const NUMBER_FORMATS: readonly SettingChoice[] = fields.numberFormat.literals.map(
  (numberFormat) => ({
    value: numberFormat,
    label: formatAmount(123_456_789, { numberFormat, hideFraction: false }),
    change: { numberFormat },
  }),
);

export const DATE_FORMATS: readonly SettingChoice[] = fields.dateFormat.literals.map(
  (dateFormat) => ({ value: dateFormat, label: dateFormat, change: { dateFormat } }),
);

export const WEEKDAYS: readonly SettingChoice[] = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
].map((label, firstDayOfWeek) => ({
  value: String(firstDayOfWeek),
  label,
  change: { firstDayOfWeek },
}));

export const changeOf = (choices: readonly SettingChoice[], value: string): SettingsChange =>
  choices.find((choice) => choice.value === value)?.change ?? {};

export const TextSettingSchema = Schema.Literals(["name", "currency", "categoryDepth"]);

export type TextSetting = typeof TextSettingSchema.Type;

export type Typed =
  | { readonly kind: "save"; readonly change: SettingsChange }
  | { readonly kind: "keep" }
  | { readonly kind: "reset" };

const KEEP: Typed = { kind: "keep" };

const readers: Record<TextSetting, (text: string, saved: Settings) => Typed> = {
  name: (text, { name }) =>
    text.trim() === "" || text === name ? KEEP : { kind: "save", change: { name: text.trim() } },
  currency: (text, { currency }) =>
    text.trim() === "" || text === currency
      ? KEEP
      : { kind: "save", change: { currency: text.trim().toUpperCase() } },
  categoryDepth: (text, saved) => {
    const categoryDepth = Number(text);

    if (!Number.isInteger(categoryDepth) || categoryDepth < 1) {
      return { kind: "reset" };
    }

    return categoryDepth === saved.categoryDepth
      ? KEEP
      : { kind: "save", change: { categoryDepth } };
  },
};

export const readTyped = (setting: TextSetting, text: string, saved: Settings): Typed =>
  readers[setting](text, saved);

export const resetsOnFailure = (setting: TextSetting) => setting === "categoryDepth";
