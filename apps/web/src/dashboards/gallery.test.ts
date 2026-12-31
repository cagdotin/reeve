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

  it("offers a saved custom report under its own heading, and no other saved report", () => {
    expect(gallerySections([saved("a", "net-worth")])).toEqual(gallerySections([]));
    const last = gallerySections([saved("a", "net-worth"), saved("b", "custom")]).at(-1);
    expect(last?.label).toBe("Your custom reports");
    expect(last?.entries.map(({ name }) => name)).toEqual(["Report b"]);
  });

  it("places a saved report by its id and any other widget with its usual settings", () => {
    expect(placementFor({ id: "b", type: "custom-report" })).toEqual({
      type: "custom-report",
      reportId: "b",
      width: 6,
      height: 3,
    });
    expect(placementFor({ id: "net-worth-card", type: "net-worth-card" })).toEqual(
      additionOf("net-worth-card"),
    );
  });
});
