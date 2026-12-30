import { Schema, Predicate } from "effect";
import { InvalidRequest, NotFound } from "@reeve/contract";
import { SavedReportDefinition, reportSettings } from "@reeve/contract/catalog";
import type { ReportType, WidgetConfig } from "@reeve/contract/catalog";
import { eq } from "drizzle-orm";
import { writeSettings } from "../book.ts";
import type { Book } from "../book.ts";
import { rowReader } from "../db/rows.ts";
import * as t from "../db/schema.ts";
import { inTransaction } from "../db/open.ts";
import { DEFAULT_DEFINITION } from "./custom.ts";
import { createDashboardPage, seedTodayWidgets, uniqueReportName } from "./dashboard.ts";
import { createSavedReport, readableDefinition } from "./saved-reports.ts";
import {
  defaultConfig,
  frozenContent,
  legacySettings,
  parseJson,
  recordOf,
  reportTypeOf,
  reportLabels,
  validateConfig,
} from "./widget-config.ts";

const StoredReports = rowReader(Schema.Struct({ id: Schema.String, definition: Schema.String }));

const StoredWidgetSchema = Schema.Struct({
  id: Schema.String,
  type: Schema.String,
  meta: Schema.NullOr(Schema.String),
});

type StoredWidget = typeof StoredWidgetSchema.Type;

const StoredWidgets = rowReader(StoredWidgetSchema);

const decodeCustomSettings = Schema.decodeUnknownSync(reportSettings.custom);

const decodeDefinition = Schema.decodeUnknownSync(SavedReportDefinition);

const leavingUnreadable = (migrate: () => void) => {
  try {
    migrate();
  } catch (error) {
    if (
      !(
        error instanceof SyntaxError ||
        Schema.isSchemaError(error) ||
        Schema.is(InvalidRequest)(error) ||
        Schema.is(NotFound)(error)
      )
    ) {
      throw error;
    }
  }
};

const migrateReport = (
  book: Book,
  report: { readonly id: string; readonly definition: string },
) => {
  const old = parseJson(report.definition);

  if (frozenContent("", old) || recordOf(old).version !== undefined) {
    return;
  }

  const definition = {
    version: 1,
    type: "custom",
    settings: { ...DEFAULT_DEFINITION(), ...decodeCustomSettings(old) },
    scope: { accounts: { mode: "all" } },
  };

  book.client
    .prepare("UPDATE custom_reports SET definition = ?, legacy_definition = ? WHERE id = ?")
    .run(JSON.stringify(definition), report.definition, report.id);
};

interface MigratedWidget {
  readonly config: WidgetConfig;
  readonly reportId: string | null;
}

const customReportOfWidget = (book: Book, meta: Schema.JsonObject): string | null => {
  const report = Predicate.isString(meta.id)
    ? book.db.select().from(t.customReports).where(eq(t.customReports.id, meta.id)).get()
    : undefined;

  return report !== undefined && readableDefinition(report.definition)?.type === "custom"
    ? report.id
    : null;
};

const fontSizeOf = (type: ReportType, meta: Schema.JsonObject) =>
  type === "summary" && Predicate.isString(meta.content)
    ? recordOf(parseJson(meta.content)).fontSize
    : meta.fontSize;

const migrateReportWidget = (
  book: Book,
  widget: StoredWidget,
  type: ReportType,
  meta: Schema.JsonObject,
  base: WidgetConfig,
): MigratedWidget => {
  const definition = decodeDefinition({
    version: 1,
    type,
    settings: legacySettings(type, meta),
    scope: { accounts: { mode: "all" } },
  });

  const fontSize = fontSizeOf(type, meta);

  const config = validateConfig(
    book,
    widget.type,
    Predicate.isNumber(fontSize) ? { ...base, presentation: { fontSize } } : base,
  );

  const name = Predicate.isString(meta.name) ? meta.name : reportLabels[type];
  const report = createSavedReport(book, { name: uniqueReportName(book, name), definition });

  return { config, reportId: report.id };
};

const migrateMarkdown = (
  book: Book,
  widget: StoredWidget,
  meta: Schema.JsonObject,
  { version, title, presentation }: WidgetConfig,
): MigratedWidget => ({
  config: validateConfig(book, widget.type, {
    version,
    title,
    presentation,
    settings: Object.fromEntries(
      Object.entries(meta).filter(([key]) => key === "content" || key === "text_align"),
    ),
  }),
  reportId: null,
});

const migratedWidget = (
  book: Book,
  widget: StoredWidget,
  meta: Schema.JsonObject,
): MigratedWidget | undefined => {
  const base = { ...defaultConfig(), title: Predicate.isString(meta.name) ? meta.name : null };
  const type = reportTypeOf(widget.type);

  if (type === "custom") {
    return { config: base, reportId: customReportOfWidget(book, meta) };
  }

  if (type !== undefined) {
    return migrateReportWidget(book, widget, type, meta, base);
  }

  return widget.type === "markdown-card" ? migrateMarkdown(book, widget, meta, base) : undefined;
};

const migrateWidget = (book: Book, widget: StoredWidget) => {
  const raw = widget.meta === null ? null : parseJson(widget.meta);

  if (frozenContent(widget.type, raw) || (raw !== null && !Predicate.isObject(raw))) {
    return;
  }

  const migrated = migratedWidget(book, widget, recordOf(raw));

  if (migrated !== undefined) {
    book.db.update(t.widgets).set(migrated).where(eq(t.widgets.id, widget.id)).run();
  }
};

export const initializeDashboards = (book: Book) => {
  inTransaction(
    book.client,
    () => {
      if (
        book.db
          .select()
          .from(t.settings)
          .where(eq(t.settings.key, "homeInitializedVersion"))
          .get() !== undefined
      ) {
        return;
      }

      for (const report of StoredReports.all(
        book.client.prepare("SELECT id, definition FROM custom_reports ORDER BY id"),
      )) {
        leavingUnreadable(() => {
          migrateReport(book, report);
        });
      }

      for (const widget of StoredWidgets.all(
        book.client.prepare("SELECT id, type, meta FROM widgets ORDER BY id"),
      )) {
        leavingUnreadable(() => {
          migrateWidget(book, widget);
        });
      }

      const today = createDashboardPage(book, "Today");
      seedTodayWidgets(book, today.id);
      writeSettings(book.db, { defaultDashboardId: today.id });
      book.client.exec("DELETE FROM undo_log");
      book.db.insert(t.settings).values({ key: "homeInitializedVersion", value: "1" }).run();
    },
    { record: false },
  );
};
