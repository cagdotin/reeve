import type { SavedReportInfo } from "@reeve/contract/catalog";
import { describe, expect, it } from "@effect/vitest";
import { gallerySections, placementFor } from "./gallery.ts";
import { additionOf, isWidgetType, WIDGETS } from "./widget-specs.ts";

const saved = (id: string, type: "custom" | "net-worth"): SavedReportInfo => ({
  id,
  name: `Report ${id}`,
  createdAt: 0,
  definition: { version: 1, type, settings: {}, scope: { accounts: { mode: "all" } } },
});

const entriesOf = (reports: readonly SavedReportInfo[]) =>
  gallerySections(reports).flatMap(({ entries }) => entries);

describe("the widget gallery", () => {
  it("shows every widget that can be added, once, and says what it does", () => {
    const addable = Object.keys(WIDGETS)
      .filter(isWidgetType)
      .filter((type) => WIDGETS[type].add !== undefined);
    const entries = entriesOf([]);
    expect(entries.map(({ type }) => type).toSorted()).toEqual(addable.toSorted());
    expect(entries.filter(({ about, name }) => about === "" || name === "")).toEqual([]);
  });

  it("offers every report the person saved under its own heading, by name", () => {
    const last = gallerySections([saved("b", "custom"), saved("a", "net-worth")]).at(-1);
    expect(last?.label).toBe("Saved reports");
    expect(last?.entries.map(({ about, name, type }) => [name, type, about])).toEqual([
      ["Report a", "net-worth-card", "Saved from Net worth"],
      ["Report b", "custom-report", "Saved from Custom report"],
    ]);
  });

  it("starts a widget from a saved report, or from its usual settings", () => {
    expect(placementFor({ reportId: "b", type: "sankey-card" })).toEqual({
      type: "sankey-card",
      reportId: "b",
      width: 12,
      height: 4,
    });
    expect(placementFor({ reportId: null, type: "net-worth-card" })).toEqual(
      additionOf("net-worth-card"),
    );
  });
});
