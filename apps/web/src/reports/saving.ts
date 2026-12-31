import type { SavedReport, SavedReportDefinition, SavedReportUsage } from "@reeve/contract/catalog";

export type Placements = (typeof SavedReportUsage.Type)["placements"];

export const updatePayload = (definition: SavedReportDefinition, name: string) => ({
  name,
  settings: definition.settings,
});

export const newReportName = (name: string, saved: SavedReport | null) =>
  saved === null ? name : `${name} copy`;

export const saveConsequence = (placements: Placements | null): string => {
  if (placements === null) {
    return "Every widget that shows it will show these settings too.";
  }

  return placements.length === 1
    ? "The widget that shows it will show these settings too."
    : `The ${placements.length} widgets that show it will show these settings too.`;
};
