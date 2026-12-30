import { Schema } from "effect";
import { Automation, automationScript } from "#demos/automation";
import { History, historyScript } from "#demos/history";
import { Insights, insightsScript } from "#demos/insights";
import { Search, searchScript } from "#demos/search";
import { Shortcuts, shortcutsScript } from "#demos/shortcuts";
import { TILES } from "#demos/tiles";

export const TileNameSchema = Schema.Literals(TILES);

export const FEATURES = {
  insights: {
    title: "Dashboards you arrange",
    description:
      "Build as many dashboards as you like from widgets: net worth, cash flow, spending, Sankey, forecasts and your own custom reports.",
    script: insightsScript,
    Demo: Insights,
  },
  automation: {
    title: "Bank sync that sorts itself",
    description:
      "New transactions arrive from your bank and rules rename payees and set categories before you look.",
    script: automationScript,
    Demo: Automation,
  },
  search: {
    title: "Fourteen kinds of report",
    description:
      "From net worth and cash flow to balance forecasts, crossover point and Monte Carlo.",
    script: searchScript,
    Demo: Search,
  },
  shortcuts: {
    title: "A CLI for you and your agents",
    description: "Every operation is a command, so scripts and agents can keep your books.",
    script: shortcutsScript,
    Demo: Shortcuts,
  },
  history: {
    title: "Undo anything",
    description: "Every change is one step back, whether you made it, a rule did, or an agent did.",
    script: historyScript,
    Demo: History,
  },
};
