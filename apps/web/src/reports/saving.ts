import type { SavedReportDefinition } from "@reeve/contract/catalog";
import { isWidget } from "./source.ts";
import type { ReportSourceValue, WidgetSource } from "./source.ts";

type Settings = SavedReportDefinition["settings"];

export const updatePayload = (settings: Settings, name: string) => ({ name, settings });

export const widgetPayload = (
  { config, name: shown }: WidgetSource,
  settings: Settings,
  name: string,
) => (name === shown ? { settings } : { settings, config: { ...config, title: name } });

export const newReportName = (name: string, saved: ReportSourceValue | null) =>
  saved === null || isWidget(saved) ? name : `${name} copy`;

export const saveLabel = (saved: ReportSourceValue | null) => {
  if (saved === null) {
    return "Save as new report";
  }
  return isWidget(saved) ? "Save widget" : "Save report";
};
