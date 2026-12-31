import type { SavedReportDefinition } from "@reeve/contract/catalog";
import { describe, expect, it } from "@effect/vitest";
import { widget } from "#testing/fixtures";
import { COLUMNS } from "./grid-layout.ts";
import { configFrom, draftOf } from "./widget-draft.ts";
import {
  additionOf,
  cardOf,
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

const definition: SavedReportDefinition = {
  version: 1,
  type: "net-worth",
  settings: {},
  scope: { accounts: { mode: "budgeted" } },
};

describe("a widget's name", () => {
  it("is its own title, else its kind's", () => {
    const titled = widget("net-worth-card", {
      config: { ...placement, scope: inherit, title: "Mine" },
    });
    expect(widgetName(titled)).toBe("Mine");
    expect(widgetName(widget("net-worth-card"))).toBe("Net Worth");
    expect(widgetName(widget("future-thing-card"))).toBe("future thing");
    expect(widgetLabel(widget("markdown-card"))).toBe("text widget");
  });
});

describe("where a widget leads", () => {
  it("opens its own report in full", () => {
    expect(widgetTarget(widget("net-worth-card", { definition }))).toEqual({
      href: "/reports/net-worth?widget=w",
      label: "Open Net Worth",
    });
    expect(widgetTarget(widget("custom-report"))?.href).toBe("/reports/custom?widget=w");
  });

  it("opens a page for a summary, and nothing while unavailable", () => {
    expect(widgetTarget(widget("upcoming-transactions"))?.href).toBe("/schedules");
    expect(widgetTarget(widget("category-pace", { availability: "invalid-config" }))).toBeNull();
    expect(widgetTarget(widget("markdown-card"))).toBeNull();
  });

  it("knows the card of every report type", () => {
    expect(cardOf("balance-forecast")).toBe("balance-forecast-card");
    expect(cardOf("custom")).toBe("custom-report");
  });
});

describe("a widget's accounts", () => {
  it("are its report settings' until its placement fixes others", () => {
    expect(widgetScopes({ ...placement, scope: inherit }, definition)).toEqual({
      shown: { mode: "budgeted" },
      fixed: undefined,
    });
    expect(widgetScopes({ ...placement, scope: fixed }, definition)).toEqual({
      shown: { mode: "offbudget" },
      fixed: { mode: "offbudget" },
    });
  });

  it("are none for a report that follows no accounts", () => {
    const sankey: SavedReportDefinition = { ...definition, type: "sankey", settings: {} };
    expect(widgetScopes({ ...placement, scope: fixed }, sankey)).toEqual({});
  });
});

describe("adding a widget", () => {
  it("gives every widget its settings", () => {
    expect(additionOf("formula-card")).toEqual({
      type: "formula-card",
      config: { ...placement, scope: inherit },
      settings: { formula: "=1+1" },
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
