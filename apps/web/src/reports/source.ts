import { SavedReportDefinition, WidgetConfig } from "@reeve/contract/catalog";
import type { DashboardPage, ReportType, SavedReportInfo } from "@reeve/contract/catalog";
import { effectiveScope } from "@reeve/contract/rules";
import { Predicate, Schema } from "effect";
import { UiSchema } from "effect/ui";
import { widgetName } from "#dashboards/widget-specs";

const held = { id: Schema.String, name: Schema.String, definition: SavedReportDefinition };

export const ReportSource = UiSchema.TaggedEnum({
  Report: held,
  Widget: {
    ...held,
    config: WidgetConfig,
    dashboard: Schema.Struct({ id: Schema.String, name: Schema.String }),
  },
});

export type ReportSourceValue = typeof ReportSource.Type;

export type WidgetSource = Extract<ReportSourceValue, { readonly config: unknown }>;

export const isWidget = (source: ReportSourceValue | null): source is WidgetSource =>
  Predicate.isTagged(source, "Widget");

export const savedReport = (info: SavedReportInfo, type: ReportType): ReportSourceValue | null => {
  if (!("definition" in info) || info.definition.type !== type) {
    return null;
  }
  const { definition, id, name } = info;
  return ReportSource.Report({ id, name, definition });
};

export const placedWidget = (
  pages: readonly DashboardPage[],
  id: string,
  type: ReportType,
): ReportSourceValue | null => {
  const page = pages.find(({ widgets }) => widgets.some((widget) => widget.id === id));
  const widget = page?.widgets.find((each) => each.id === id);
  if (page === undefined || widget === undefined) {
    return null;
  }
  const { availability, config, definition } = widget;
  if (availability !== "available" || config === null || definition?.type !== type) {
    return null;
  }
  const accounts = effectiveScope({
    placement: config.scope?.accounts,
    saved: definition.scope.accounts,
  });
  return ReportSource.Widget({
    id,
    name: widgetName(widget),
    definition: { ...definition, scope: { accounts } },
    config,
    dashboard: { id: page.id, name: page.name },
  });
};
