import type { SavedReport } from "@reeve/contract/catalog";
import { describe, expect, it } from "@effect/vitest";
import { widget } from "#testing/fixtures";
import { COLUMNS } from "./grid-layout.ts";
import { configFrom, draftOf } from "./widget-draft.ts";
import {
  additionOf,
  specOf,
  widgetLabel,
  widgetName,
  widgetScopes,
  widgetTarget,
  WIDGETS,
} from "./widget-specs.ts";

const placement = { version: 1 as const, title: null, presentation: {} };

const inherit = { accounts: { mode: "inherit" as const } };

const fixed = { accounts: { mode: "fixed" as const, value: { mode: "offbudget" as const } } };

const saved: SavedReport = {
  id: "r",
  name: "Family",
  createdAt: 0,
  definition: {
    version: 1,
    type: "net-worth",
    settings: {},
    scope: { accounts: { mode: "budgeted" } },
  },
};

describe("a widget's name", () => {
  it("is its own title, else its report's, else its kind's", () => {
    const titled = widget("net-worth-card", {
      config: { ...placement, scope: inherit, title: "Mine" },
    });
    expect(widgetName(titled, "Family")).toBe("Mine");
    expect(widgetName(widget("net-worth-card"), "Family")).toBe("Family");
    expect(widgetName(widget("net-worth-card"))).toBe("Net Worth");
    expect(widgetName(widget("future-thing-card"))).toBe("future thing");
    expect(widgetLabel(widget("markdown-card"))).toBe("text widget");
  });
});

describe("where a widget leads", () => {
  it("opens its saved report, with a scope only when it shows another", () => {
    const linked = widget("net-worth-card", { reportId: "r" });
    expect(widgetTarget(linked, "Family")).toEqual({
      href: "/reports/net-worth?report=r",
      label: "Open Family",
    });
    expect(widgetTarget(linked, "Family", { mode: "all" })?.href).toBe(
      `/reports/net-worth?report=r&scope=${encodeURIComponent('{"mode":"all"}')}`,
    );
  });

  it("opens a page for a summary, and nothing while unavailable", () => {
    expect(widgetTarget(widget("upcoming-transactions"), "")?.href).toBe("/schedules");
    expect(
      widgetTarget(widget("category-pace", { availability: "invalid-config" }), ""),
    ).toBeNull();
    expect(widgetTarget(widget("markdown-card"), "")).toBeNull();
  });
});

describe("a widget's accounts", () => {
  it("are its report's until the placement fixes others", () => {
    expect(widgetScopes({ ...placement, scope: inherit }, saved)).toEqual({
      shown: { mode: "budgeted" },
      opened: undefined,
      fixed: undefined,
    });
    expect(widgetScopes({ ...placement, scope: fixed }, saved)).toEqual({
      shown: { mode: "offbudget" },
      opened: { mode: "offbudget" },
      fixed: { mode: "offbudget" },
    });
  });

  it("are none for a report that follows no accounts", () => {
    const sankey: SavedReport = {
      ...saved,
      definition: { ...saved.definition, type: "sankey", settings: {} },
    };
    expect(widgetScopes({ ...placement, scope: fixed }, sankey)).toEqual({});
  });
});

describe("adding a widget", () => {
  it("makes a report for a report widget, and settings for a text or a list", () => {
    expect(additionOf("formula-card")).toEqual({
      type: "formula-card",
      config: { ...placement, scope: inherit },
      report: { settings: { formula: "=1+1" } },
      width: 3,
      height: 2,
    });
    expect(additionOf("home-insight")).toEqual({
      type: "home-insight",
      config: { ...placement, scope: inherit, settings: {} },
      width: 6,
      height: 3,
    });
    expect(additionOf("markdown-card").config).toEqual({
      ...placement,
      settings: {
        content: "### Text Widget\n\nEdit this widget to change the **markdown** content.",
      },
    });
  });
});

describe("the size a widget is added with", () => {
  it("fits the grid and is never below what the widget can be resized to", () => {
    const misfits = Object.values(WIDGETS).filter(
      ({ min, size }) => size.w < min.w || size.h < min.h || size.w > COLUMNS,
    );
    expect(misfits).toEqual([]);
  });
});

describe("a widget's settings", () => {
  it("start from their defaults and change only what the dialog shows", () => {
    const spec = specOf("upcoming-transactions");
    const config = { ...placement, scope: inherit, settings: { limit: 3 } };
    const draft = draftOf(config, spec);
    expect(draft.fields).toEqual({ daysAhead: "31" });
    expect(
      configFrom(config, spec, { ...draft, title: "  Bills ", fields: { daysAhead: "90" } }),
    ).toEqual({ ...config, title: "Bills", settings: { limit: 3, daysAhead: 90 } });
  });

  it("keep a report widget without settings of its own, and clear an emptied title", () => {
    const spec = specOf("summary-card");
    const config = { ...placement, title: "Old", scope: fixed };
    const draft = draftOf(config, spec);
    expect(draft.fontSize).toBe("20");
    expect(configFrom(config, spec, { ...draft, title: " ", fontSize: "32" })).toEqual({
      ...config,
      title: null,
      presentation: { fontSize: 32 },
    });
  });

  it("hold a text widget's words and alignment", () => {
    const spec = specOf("markdown-card");
    const config = { ...placement, settings: { content: "a" } };
    const draft = draftOf(config, spec);
    expect(configFrom(config, spec, { ...draft, content: "b", align: "right" })).toEqual({
      ...config,
      settings: { content: "b", text_align: "right" },
    });
  });
});
