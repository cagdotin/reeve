import { SavedReportDefinition, WidgetType as WidgetTypeSchema } from "@reeve/contract/catalog";
import type { SavedReportInfo } from "@reeve/contract/catalog";
import { Schema } from "effect";
import { REPORT_LIBRARY, savedEntries } from "#reports/library";
import { inApp } from "#routes";
import { COLUMNS } from "./grid-layout.ts";
import { additionOf, cardOf, isWidgetType, WIDGETS } from "./widget-specs.ts";
import type { WidgetSpec, WidgetType } from "./widget-specs.ts";

export const GalleryEntrySchema = Schema.Struct({
  id: Schema.String,
  type: WidgetTypeSchema,
  name: Schema.String,
  about: Schema.String,
  definition: Schema.NullOr(SavedReportDefinition),
  reportId: Schema.NullOr(Schema.String),
});

export type GalleryEntry = typeof GalleryEntrySchema.Type;

interface GallerySection {
  readonly label: string;
  readonly entries: readonly GalleryEntry[];
}

export const YOUR_MONEY = "Your money";

export const MAKE_YOUR_OWN = "Make your own";

const SAVED = "Saved reports";

const reportPath = ({ report }: WidgetSpec) => inApp(`/reports/${report}`);

const decodeDefinition = Schema.decodeUnknownSync(SavedReportDefinition);

const usualDefinition = ({ add, report }: WidgetSpec) =>
  report === undefined
    ? null
    : decodeDefinition({
        version: 1,
        type: report,
        settings: add?.settings ?? {},
        scope: { accounts: { mode: "all" } },
      });

const entryOf = (type: WidgetType, name: string, about: string): GalleryEntry => ({
  id: type,
  type,
  name,
  about,
  definition: usualDefinition(WIDGETS[type]),
  reportId: null,
});

const addable = Object.keys(WIDGETS)
  .filter(isWidgetType)
  .filter((type) => WIDGETS[type].add !== undefined);

const localEntries = (kinds: readonly WidgetSpec["kind"][]) =>
  addable
    .values()
    .filter((type) => kinds.includes(WIDGETS[type].kind))
    .map((type) => entryOf(type, WIDGETS[type].label, WIDGETS[type].add?.about ?? ""))
    .toArray();

const isWide = ({ type }: GalleryEntry) => WIDGETS[type].size.w === COLUMNS;

const wideLast = (entries: readonly GalleryEntry[]) =>
  entries.toSorted((a, b) => Number(isWide(a)) - Number(isWide(b)));

const BUILT_IN: readonly GallerySection[] = [
  { label: YOUR_MONEY, entries: localEntries(["summary", "work-list"]) },
  ...REPORT_LIBRARY.map(({ label, reports }) => ({
    label,
    entries: wideLast([
      ...reports.flatMap(({ about, to }) =>
        addable.flatMap((type) =>
          reportPath(WIDGETS[type]) === to ? [entryOf(type, WIDGETS[type].label, about)] : [],
        ),
      ),
      ...(label === MAKE_YOUR_OWN ? localEntries(["text"]) : []),
    ]),
  })),
];

export const gallerySections = (reports: readonly SavedReportInfo[]): readonly GallerySection[] => {
  const entries = savedEntries(reports).flatMap(({ about, label, report }) => {
    const { definition, id } = report;
    const type = cardOf(definition.type);
    return type === undefined ? [] : [{ id, type, name: label, about, definition, reportId: id }];
  });
  return entries.length === 0
    ? BUILT_IN
    : [...BUILT_IN, { label: SAVED, entries: wideLast(entries) }];
};

export const placementFor = ({ reportId, type }: Pick<GalleryEntry, "reportId" | "type">) => {
  const { size } = WIDGETS[type];
  return reportId === null ? additionOf(type) : { type, reportId, width: size.w, height: size.h };
};
