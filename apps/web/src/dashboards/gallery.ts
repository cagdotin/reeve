import { SavedReport, WidgetType as WidgetTypeSchema } from "@reeve/contract/catalog";
import type { SavedReportInfo } from "@reeve/contract/catalog";
import { Schema } from "effect";
import { REPORT_LIBRARY } from "#reports/library";
import { COLUMNS } from "./grid-layout.ts";
import { additionOf, isSavedReport, isWidgetType, WIDGETS } from "./widget-specs.ts";
import type { WidgetSpec, WidgetType } from "./widget-specs.ts";

export const GalleryEntrySchema = Schema.Struct({
  id: Schema.String,
  type: WidgetTypeSchema,
  name: Schema.String,
  about: Schema.String,
  report: Schema.NullOr(SavedReport),
});

export type GalleryEntry = typeof GalleryEntrySchema.Type;

interface GallerySection {
  readonly label: string;
  readonly entries: readonly GalleryEntry[];
}

export const YOUR_MONEY = "Your money";

export const MAKE_YOUR_OWN = "Make your own";

const SAVED = "Your custom reports";

const reportPath = ({ report }: WidgetSpec) => `/reports/${report}`;

const decodeReport = Schema.decodeUnknownSync(SavedReport);

const usualReport = (type: WidgetType, name: string) => {
  const spec = WIDGETS[type];
  return spec.report === undefined
    ? null
    : decodeReport({
        id: `usual:${type}`,
        name,
        createdAt: 0,
        definition: {
          version: 1,
          type: spec.report,
          settings: spec.add?.settings ?? {},
          scope: { accounts: { mode: "all" } },
        },
      });
};

const entryOf = (type: WidgetType, name: string, about: string): GalleryEntry => ({
  id: type,
  type,
  name,
  about,
  report: usualReport(type, name),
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
  const custom = reports
    .values()
    .filter(isSavedReport)
    .filter(({ definition }) => definition.type === "custom")
    .map((report) => ({
      id: report.id,
      type: "custom-report" as const,
      name: report.name,
      about: "A report you saved",
      report,
    }))
    .toArray();
  return custom.length === 0 ? BUILT_IN : [...BUILT_IN, { label: SAVED, entries: custom }];
};

export const placementFor = ({ id, type }: Pick<GalleryEntry, "id" | "type">) =>
  type === "custom-report"
    ? { type, reportId: id, width: WIDGETS[type].size.w, height: WIDGETS[type].size.h }
    : additionOf(type);
