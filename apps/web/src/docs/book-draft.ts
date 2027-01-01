import { BookSettings } from "@reeve/contract";
import type { BookSettings as Settings } from "@reeve/contract";
import { Schema } from "effect";
import type { SettingsChange } from "#settings/changes";

export const BookDraftSchema = Schema.Struct({
  name: Schema.NullOr(Schema.String),
  currency: Schema.NullOr(Schema.String),
  budgetType: Schema.NullOr(BookSettings.fields.budgetType),
});

type BookDraft = typeof BookDraftSchema.Type;

export const NO_BOOK_CHANGES: BookDraft = { name: null, currency: null, budgetType: null };

export const bookChange = (saved: Settings, draft: BookDraft): SettingsChange | null => {
  const name = (draft.name ?? saved.name).trim();
  const currency = (draft.currency ?? saved.currency).trim().toUpperCase();
  const budgetType = draft.budgetType ?? saved.budgetType;
  const isSame =
    name === saved.name && currency === saved.currency && budgetType === saved.budgetType;
  return isSame || name === "" || currency === "" ? null : { name, currency, budgetType };
};
