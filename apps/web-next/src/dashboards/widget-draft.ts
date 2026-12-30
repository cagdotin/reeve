import type { WidgetConfig } from "@reeve/contract/catalog";
import { Option, Schema } from "effect";
import type { WidgetSpec } from "./widget-specs.ts";

const AlignSchema = Schema.Literals(["left", "center", "right"]);

export const isAlign = Schema.is(AlignSchema);

export const WidgetDraftSchema = Schema.Struct({
  title: Schema.String,
  fontSize: Schema.String,
  content: Schema.String,
  align: AlignSchema,
  fields: Schema.Record(Schema.String, Schema.String),
});

export type WidgetDraft = typeof WidgetDraftSchema.Type;

export const FONT_SIZES = ["16", "20", "24", "28", "32", "40", "48", "64"].map((value) => ({
  value,
  label: `${value}px`,
}));

export const ALIGNMENTS = [
  { value: "left", label: "Left" },
  { value: "center", label: "Center" },
  { value: "right", label: "Right" },
];

type LocalSettings = Extract<WidgetConfig, { readonly settings: unknown }>["settings"];

const settingsOf = (config: WidgetConfig): LocalSettings =>
  "settings" in config ? config.settings : {};

const LocalSettingsSchema = Schema.Struct({
  content: Schema.optional(Schema.String),
  text_align: Schema.optional(AlignSchema),
  limit: Schema.optional(Schema.Finite),
  daysAhead: Schema.optional(Schema.Finite),
});

const decodeSettings = Schema.decodeUnknownOption(LocalSettingsSchema);

export const localSettings = (config: WidgetConfig | null): typeof LocalSettingsSchema.Type =>
  config === null ? {} : Option.getOrElse(decodeSettings(settingsOf(config)), () => ({}));

export const draftOf = (config: WidgetConfig, spec: WidgetSpec | undefined): WidgetDraft => {
  const settings = localSettings(config);

  return {
    title: config.title ?? "",
    fontSize: String(config.presentation.fontSize ?? spec?.fontSize ?? ""),
    content: settings.content ?? "",
    align: settings.text_align ?? "left",
    fields: Object.fromEntries(
      (spec?.fields ?? []).map(({ fallback, key }) => [key, String(settings[key] ?? fallback)]),
    ),
  };
};

const settingsFrom = (config: WidgetConfig, spec: WidgetSpec, draft: WidgetDraft): WidgetConfig => {
  if (spec.kind === "text") {
    return { ...config, settings: { content: draft.content, text_align: draft.align } };
  }

  if (spec.fields === undefined) {
    return config;
  }

  const fields = Object.fromEntries(spec.fields.map(({ key }) => [key, Number(draft.fields[key])]));

  return { ...config, settings: { ...settingsOf(config), ...fields } };
};

export const configFrom = (
  config: WidgetConfig,
  spec: WidgetSpec | undefined,
  draft: WidgetDraft,
): WidgetConfig => {
  const title = draft.title.trim();
  const named = { ...config, title: title === "" ? null : title };

  if (spec === undefined) {
    return named;
  }

  const settled = settingsFrom(named, spec, draft);

  return spec.fontSize === undefined
    ? settled
    : {
        ...settled,
        presentation: { ...settled.presentation, fontSize: Number(draft.fontSize) },
      };
};
