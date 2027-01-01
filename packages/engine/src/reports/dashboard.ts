import type { CustomReport, DashboardPage, PageHost, PageWidgets, Widget } from "./types.ts";
import type { Schema } from "effect";
import { localWidgetSettings } from "@reeve/contract/catalog";
import type { ReportType, SavedReportDefinition, WidgetConfig } from "@reeve/contract/catalog";
import { followsScope, SCOPED_REPORTS } from "@reeve/contract/rules";
import { asc, eq, isNull } from "drizzle-orm";
import { invalid, newId, notFound, readSettings, writeSettings } from "../book.ts";
import type { Book } from "../book.ts";
import * as t from "../db/schema.ts";
import { DEFAULT_DEFINITION } from "./custom.ts";
import type { Definition } from "./custom.ts";
import {
  completeDefinition,
  createSavedReport,
  deleteSavedReport,
  listSavedReports,
  readableDefinition,
  savedReportOf,
  updateSavedReport,
} from "./saved-reports.ts";
import {
  defaultConfig,
  frozenContent,
  parseDefinition,
  reportTypeOf,
  same,
  validateConfig,
} from "./widget-config.ts";
import type { DraftDefinition, DraftSettings } from "./widget-config.ts";
import { defined } from "../defined.ts";
import type { BookInput } from "../handler.ts";
import { changeRow } from "../db/change.ts";

type WidgetRow = typeof t.widgets.$inferSelect;

type WidgetType = BookInput<"add_widget">["type"];

const widgetRow = (book: Book, id: string): WidgetRow => {
  const row = book.db.select().from(t.widgets).where(eq(t.widgets.id, id)).get();
  if (row === undefined || frozenContent(row.type, row.meta)) {
    return notFound("widget", id);
  }
  return row;
};

const hostOf = (book: Book, pageId: string): PageHost | null =>
  book.db
    .select({ host: t.dashboardPages.host })
    .from(t.dashboardPages)
    .where(eq(t.dashboardPages.id, pageId))
    .get()?.host ?? null;

const overridesScope = (config: WidgetConfig, host: PageHost | null) =>
  host !== null || ("scope" in config && config.scope?.accounts.mode === "fixed");

const toWidget = (book: Book, row: WidgetRow): Widget => {
  let config: WidgetConfig | null = null;
  let definition: SavedReportDefinition | null = null;
  let availability: Widget["availability"] = "available";
  try {
    config = validateConfig(book, row.type, row.config);
    const type = reportTypeOf(row.type);
    if (type !== undefined) {
      const held = row.definition === null ? undefined : readableDefinition(row.definition);
      if (row.definition === null) {
        availability = "missing-report";
      } else if (
        held === undefined ||
        held.type !== type ||
        (!followsScope(held) &&
          (held.scope.accounts.mode !== "all" || overridesScope(config, hostOf(book, row.pageId))))
      ) {
        availability = "unsupported";
      } else {
        definition = held;
      }
    }
  } catch {
    availability =
      reportTypeOf(row.type) === undefined && !Object.hasOwn(localWidgetSettings, row.type)
        ? "unsupported"
        : "invalid-config";
  }

  return {
    id: row.id,
    pageId: row.pageId,
    type: row.type,
    x: row.x,
    y: row.y,
    width: row.width,
    height: row.height,
    definition,
    config,
    availability,
  };
};

const rowsOn = (book: Book, pageId: string) =>
  book.db
    .select()
    .from(t.widgets)
    .where(eq(t.widgets.pageId, pageId))
    .orderBy(asc(t.widgets.y), asc(t.widgets.x), asc(t.widgets.id))
    .all();

export const widgetOf = (book: Book, id: string): Widget => toWidget(book, widgetRow(book, id));

const widgetsOf = (book: Book, pageId: string) =>
  rowsOn(book, pageId)
    .filter((row) => !frozenContent(row.type, row.meta))
    .map((row) => toWidget(book, row));

const normalPages = (book: Book) =>
  book.db
    .select()
    .from(t.dashboardPages)
    .where(isNull(t.dashboardPages.host))
    .orderBy(asc(t.dashboardPages.sortOrder), asc(t.dashboardPages.id))
    .all();

const defaultId = (book: Book) => {
  const pages = normalPages(book);
  const selected = readSettings(book.db).defaultDashboardId;
  return pages.some((page) => page.id === selected) ? selected : pages[0]?.id;
};

const pageRow = (book: Book, id: string) => {
  const row = book.db.select().from(t.dashboardPages).where(eq(t.dashboardPages.id, id)).get();
  if (row === undefined) {
    return notFound("dashboard page", id);
  }
  if (row.host !== null) {
    return invalid("Operational widget arrangements are not dashboards");
  }
  return row;
};

const pageOf = (book: Book, id: string): DashboardPage => {
  const row = pageRow(book, id);
  return {
    id: row.id,
    name: row.name,
    sortOrder: row.sortOrder,
    isDefault: defaultId(book) === id,
    widgets: widgetsOf(book, id),
  };
};

export const listDashboardPages = (book: Book): DashboardPage[] =>
  normalPages(book).map((row) => pageOf(book, row.id));

const pageName = (value: string) => {
  const name = value.trim();
  if (name === "") {
    invalid("A dashboard needs a name");
  }
  return name;
};

export const createDashboardPage = (book: Book, name: string): DashboardPage => {
  const pages = normalPages(book);
  const id = newId();
  book.db
    .insert(t.dashboardPages)
    .values({
      id,
      name: pageName(name),
      sortOrder: Math.max(-1, ...pages.map((p) => p.sortOrder)) + 1,
    })
    .run();
  return pageOf(book, id);
};

export const renameDashboardPage = (book: Book, id: string, value: string): DashboardPage => {
  const page = pageRow(book, id);
  const name = pageName(value);
  if (page.name !== name) {
    changeRow(book.db, t.dashboardPages, id, { name });
  }
  return pageOf(book, id);
};

export const setDefaultDashboard = (book: Book, id: string): DashboardPage => {
  pageRow(book, id);
  if (readSettings(book.db).defaultDashboardId !== id) {
    writeSettings(book.db, { defaultDashboardId: id });
  }
  return pageOf(book, id);
};

export const reorderDashboardPages = (book: Book, ids: readonly string[]) => {
  const pages = normalPages(book);
  if (
    new Set(ids).size !== ids.length ||
    !same([...ids].toSorted(), pages.map((p) => p.id).toSorted())
  ) {
    invalid("Supply every dashboard id exactly once");
  }

  for (const [sortOrder, id] of ids.entries()) {
    if (pages.find((p) => p.id === id)?.sortOrder !== sortOrder) {
      changeRow(book.db, t.dashboardPages, id, { sortOrder });
    }
  }
  return listDashboardPages(book);
};

export const deleteDashboardPage = (book: Book, id: string) => {
  pageRow(book, id);
  const remaining = normalPages(book).filter((p) => p.id !== id);
  if (remaining.length === 0) {
    invalid("Cannot delete the last dashboard page");
  }
  book.db.delete(t.widgets).where(eq(t.widgets.pageId, id)).run();
  book.db.delete(t.dashboardPages).where(eq(t.dashboardPages.id, id)).run();
  if (readSettings(book.db).defaultDashboardId === id) {
    writeSettings(book.db, { defaultDashboardId: defined(remaining[0]).id });
  }
  return { deleted: id };
};

export const seedTodayWidgets = (book: Book, pageId: string) => {
  const types: readonly WidgetType[] = [
    "home-insight",
    "category-pace",
    "account-balances",
    "spending-card",
    "upcoming-transactions",
    "recent-transactions",
  ];

  for (const [index, type] of types.entries()) {
    addWidget(book, {
      pageId,
      type,
      x: (index % 2) * 6,
      y: Math.floor(index / 2) * 3,
      width: 6,
      height: 3,
      ...(type === "spending-card"
        ? {
            settings: { isLive: true, mode: "single-month" },
            config: { ...defaultConfig(), title: "Spending" },
          }
        : { config: { ...defaultConfig(), settings: {} } }),
    });
  }
};

export const resetDashboardPage = (book: Book, id: string): DashboardPage => {
  pageRow(book, id);
  const visible = book.db
    .select()
    .from(t.widgets)
    .where(eq(t.widgets.pageId, id))
    .all()
    .filter((row) => !frozenContent(row.type, row.meta));
  for (const row of visible) {
    book.db.delete(t.widgets).where(eq(t.widgets.id, row.id)).run();
  }
  seedTodayWidgets(book, id);
  return pageOf(book, id);
};

const checkLayout = (layout: Pick<Widget, "x" | "y" | "width" | "height">) => {
  const { x, y, width, height } = layout;
  if (
    ![x, y, width, height].every(Number.isInteger) ||
    x < 0 ||
    x > 11 ||
    y < 0 ||
    width < 1 ||
    width > 12 ||
    height < 1 ||
    height > 100 ||
    x + width > 12
  ) {
    invalid("Invalid widget grid coordinates or size");
  }
};

const freePlace = (rows: readonly WidgetRow[], width: number) => {
  const last = rows.at(-1);
  if (last === undefined) {
    return { x: 0, y: 0 };
  }
  return last.x + last.width + width > 12
    ? { x: 0, y: Math.max(0, ...rows.map((row) => row.y + row.height)) }
    : { x: last.x + last.width, y: last.y };
};

const nextLayout = (
  book: Book,
  pageId: string,
  input: { x?: number; y?: number; width?: number; height?: number },
) => {
  const width = input.width ?? 4;
  const height = input.height ?? 2;
  const rows = rowsOn(book, pageId);
  const free = freePlace(rows, width);
  const layout = { x: input.x ?? free.x, y: input.y ?? free.y, width, height };
  checkLayout(layout);
  return layout;
};

const checkedWidget = (
  book: Book,
  type: string,
  definition: SavedReportDefinition | null,
  config: Schema.Json,
  host: PageHost | null,
) => {
  const parsed = validateConfig(book, type, config);
  const expected = reportTypeOf(type);
  if (host !== null && (expected === undefined || !SCOPED_REPORTS.has(expected))) {
    invalid(`This widget does not follow accounts, so it cannot sit on ${HOST_NAMES[host]}`);
  }
  if (definition === null) {
    return { definition: null, config: parsed };
  }
  if (definition.type !== expected) {
    invalid("Widget and report types do not match");
  }
  if (overridesScope(parsed, host) && !followsScope(definition)) {
    invalid("This report is budget-wide and cannot follow an account scope");
  }
  return { definition, config: parsed };
};

const draftOf = (type: ReportType, settings: DraftSettings): DraftDefinition => ({
  version: 1,
  type,
  settings,
  scope: { accounts: { mode: "all" } },
});

type NewWidget = Pick<BookInput<"add_widget">, "type" | "reportId" | "settings" | "config">;

const startingFrom = (
  book: Book,
  { config = defaultConfig(), reportId, settings, type }: NewWidget,
  fallback?: SavedReportDefinition | null,
) => {
  const reportType = reportTypeOf(type);
  if (reportId !== undefined && settings !== undefined) {
    invalid("Supply reportId or settings, not both");
  }
  if (reportType === undefined) {
    if (reportId !== undefined || settings !== undefined) {
      invalid("Only report widgets have report settings");
    }
    return { definition: null, config };
  }
  if (reportId === undefined) {
    return {
      definition:
        settings === undefined && fallback !== undefined
          ? fallback
          : completeDefinition(book, draftOf(reportType, settings ?? {})),
      config,
    };
  }
  const { definition, name } = savedReportOf(book, reportId);
  return { definition, config: { ...config, title: config.title ?? name } };
};

const insertWidget = (
  book: Book,
  page: { id: string; host: PageHost | null },
  layout: Pick<Widget, "x" | "y" | "width" | "height">,
  input: NewWidget,
): string => {
  const { config, definition } = startingFrom(book, input);
  const active = checkedWidget(book, input.type, definition, config, page.host);
  const id = newId();
  book.db
    .insert(t.widgets)
    .values({ id, pageId: page.id, type: input.type, ...layout, ...active })
    .run();
  return id;
};

export const addWidget = (
  book: Book,
  input: NewWidget & { pageId: string; width?: number; height?: number; x?: number; y?: number },
): Widget => {
  pageRow(book, input.pageId);
  const layout = nextLayout(book, input.pageId, input);
  return toWidget(
    book,
    widgetRow(book, insertWidget(book, { id: input.pageId, host: null }, layout, input)),
  );
};

type WidgetChange = BookInput<"update_widget">;

export const updateWidget = (book: Book, change: WidgetChange): Widget => {
  const row = widgetRow(book, change.id);
  const host = hostOf(book, row.pageId);
  if (
    host !== null &&
    [change.x, change.y, change.width, change.height].some((v) => v !== undefined)
  ) {
    invalid("A page widget keeps its size; reorder it with move_page_widget");
  }

  const layout = {
    x: change.x ?? row.x,
    y: change.y ?? row.y,
    width: change.width ?? row.width,
    height: change.height ?? row.height,
  };
  checkLayout(layout);
  let active: Pick<WidgetRow, "definition" | "config"> = {
    definition: row.definition,
    config: row.config,
  };
  if (change.config !== undefined || change.settings !== undefined) {
    const { availability, config, definition } = toWidget(book, row);
    if (availability !== "available") {
      invalid("Use repair_widget to configure an unavailable widget");
    }
    if (definition === null && change.settings !== undefined) {
      invalid("Only report widgets have report settings");
    }
    active = checkedWidget(
      book,
      row.type,
      definition === null || change.settings === undefined
        ? definition
        : completeDefinition(book, { ...definition, settings: change.settings }),
      change.config ?? config,
      host,
    );
  }

  if (
    !same(layout, { x: row.x, y: row.y, width: row.width, height: row.height }) ||
    !same(active.config, row.config) ||
    !same(active.definition, row.definition)
  ) {
    changeRow(book.db, t.widgets, row.id, { ...layout, ...active });
  }
  return toWidget(book, widgetRow(book, row.id));
};

export const updateWidgets = (book: Book, changes: readonly WidgetChange[]) => {
  if (new Set(changes.map((c) => c.id)).size !== changes.length) {
    invalid("Widget ids must be distinct");
  }
  const pages = new Set(changes.map((c) => widgetRow(book, c.id).pageId));
  if (pages.size > 1) {
    invalid("A layout batch must belong to one dashboard");
  }
  for (const page of pages) {
    pageRow(book, page);
  }
  return changes.map((change) => updateWidget(book, change));
};

export const removeWidget = (book: Book, id: string) => {
  const row = widgetRow(book, id);
  book.db.delete(t.widgets).where(eq(t.widgets.id, id)).run();
  if (hostOf(book, row.pageId) !== null) {
    stack(book, row.pageId);
  }
  return { deleted: id };
};

export const copyWidget = (book: Book, id: string, pageId: string): Widget => {
  const row = widgetRow(book, id);
  pageRow(book, pageId);
  const layout = nextLayout(book, pageId, { width: row.width, height: row.height });
  const copyId = newId();
  book.db
    .insert(t.widgets)
    .values({ ...row, id: copyId, pageId, ...layout })
    .run();
  return toWidget(book, widgetRow(book, copyId));
};

export const duplicateDashboardPage = (book: Book, id: string, name: string) => {
  pageRow(book, id);
  const page = createDashboardPage(book, name);
  for (const row of book.db.select().from(t.widgets).where(eq(t.widgets.pageId, id)).all()) {
    book.db
      .insert(t.widgets)
      .values({ ...row, id: newId(), pageId: page.id })
      .run();
  }
  return pageOf(book, page.id);
};

export const repairWidget = (book: Book, input: BookInput<"repair_widget">) => {
  const row = widgetRow(book, input.id);
  if (toWidget(book, row).availability === "available") {
    invalid("Only unavailable widgets can be repaired");
  }
  const own = row.definition === null ? undefined : readableDefinition(row.definition);
  const { config, definition } = startingFrom(
    book,
    input,
    own?.type === reportTypeOf(input.type) ? own : null,
  );
  if (definition === null && reportTypeOf(input.type) !== undefined) {
    invalid("Its report cannot be read; supply reportId or settings");
  }
  const active = checkedWidget(book, input.type, definition, config, hostOf(book, row.pageId));

  changeRow(book.db, t.widgets, row.id, { type: input.type, ...active });
  return toWidget(book, widgetRow(book, row.id));
};

const HOST_NAMES: Record<PageHost, string> = { transactions: "Transactions", payees: "Payees" };

const PAGE_WIDGET_LIMIT = 3;

const hostRow = (book: Book, host: PageHost) =>
  book.db.select().from(t.dashboardPages).where(eq(t.dashboardPages.host, host)).get();

const stack = (book: Book, pageId: string, order = rowsOn(book, pageId)) => {
  for (const [y, row] of order.entries()) {
    if (row.x !== 0 || row.y !== y || row.width !== 12 || row.height !== 1) {
      changeRow(book.db, t.widgets, row.id, { x: 0, y, width: 12, height: 1 });
    }
  }
};

export const pageWidgets = (book: Book, host: PageHost): PageWidgets => {
  const row = hostRow(book, host);
  return { host, widgets: row === undefined ? [] : widgetsOf(book, row.id) };
};

export const addPageWidget = (book: Book, input: NewWidget & { host: PageHost }): Widget => {
  let page = hostRow(book, input.host);
  if (page === undefined) {
    const id = newId();
    book.db
      .insert(t.dashboardPages)
      .values({ id, name: HOST_NAMES[input.host], sortOrder: 0, host: input.host })
      .run();
    page = defined(hostRow(book, input.host));
  }
  const rows = rowsOn(book, page.id);
  if (rows.length >= PAGE_WIDGET_LIMIT) {
    invalid(`${HOST_NAMES[input.host]} holds at most ${PAGE_WIDGET_LIMIT} widgets`);
  }
  const id = insertWidget(
    book,
    page,
    { x: 0, y: (rows.at(-1)?.y ?? -1) + 1, width: 12, height: 1 },
    input,
  );
  stack(book, page.id);
  return toWidget(book, widgetRow(book, id));
};

export const movePageWidget = (book: Book, id: string, index: number): PageWidgets => {
  const row = widgetRow(book, id);
  const host = hostOf(book, row.pageId);
  if (host === null) {
    return invalid("Arrange a dashboard's widgets with update_widgets");
  }
  const order = rowsOn(book, row.pageId).filter((each) => each.id !== id);
  if (!Number.isInteger(index) || index < 0 || index > order.length) {
    invalid(`Choose a position from 0 to ${order.length}`);
  }
  order.splice(index, 0, row);
  stack(book, row.pageId, order);
  return pageWidgets(book, host);
};

export const customReportOf = (book: Book, id: string): CustomReport => {
  const report = savedReportOf(book, id);
  if (report.definition.type !== "custom") {
    return invalid("This saved report is not a custom report");
  }
  return {
    ...DEFAULT_DEFINITION(),
    ...report.definition.settings,
    id: report.id,
    name: report.name,
  };
};

export const listCustomReports = (book: Book): CustomReport[] =>
  listSavedReports(book)
    .filter((report) => "definition" in report && report.definition.type === "custom")
    .map((report) => customReportOf(book, report.id));

export const createCustomReport = (
  book: Book,
  input: { name: string } & Partial<Definition>,
): CustomReport => {
  const { name, ...settings } = input;
  const report = createSavedReport(book, {
    name,
    definition: parseDefinition(draftOf("custom", settings)),
  });
  return customReportOf(book, report.id);
};

export const updateCustomReport = (
  book: Book,
  input: { id: string; name?: string } & Partial<Definition>,
): CustomReport => {
  const { id, name, ...fields } = input;
  const { id: _id, name: _name, ...settings } = customReportOf(book, id);
  const change = { id, settings: { ...settings, ...fields } };
  updateSavedReport(book, name === undefined ? change : { ...change, name });
  return customReportOf(book, id);
};

export const deleteCustomReport = (book: Book, id: string) => {
  customReportOf(book, id);
  return deleteSavedReport(book, id);
};
