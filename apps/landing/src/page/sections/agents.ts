import { Predicate } from "effect";
import type { Html } from "effect/ui/html";
import { CommandLine, CommandWords, Facts, Head, Link, TerminalBar } from "../pieces.ts";

type Part = string | { readonly look: "over" | "dim" | "group"; readonly text: string };

const OUTPUT: readonly (readonly Part[])[] = [
  [
    "2026-11  To Budget ",
    { look: "over", text: "-85.00" },
    "  (income 2,947.35, budgeted 3,032.35, held 0.00)",
  ],
  ["                         ", { look: "dim", text: "Budgeted         Spent       Balance" }],
  [{ look: "group", text: "Fixed Expenses" }],
  ["  Rent                   1,240.00     -1,240.00          0.00"],
  ["  Phone & Internet          55.00        -52.80         24.20"],
  ["  Gas & Electricity         95.00        -93.80          8.51"],
  ["  Transport                 70.00        -64.77        110.10"],
  [{ look: "group", text: "Everyday" }],
  ["  Groceries                410.00       -416.76        137.02"],
  ["  Dining                     0.00          0.00          0.00"],
  ["    incl. sub              200.00       -227.63         52.26"],
  ["    Restaurants            140.00       -136.43         61.12"],
  ["    Takeout                 60.00        -91.20         ", { look: "over", text: "-8.86" }],
  ["  Household                 65.00        -60.51         85.88"],
  ["  Shopping                 120.00       -296.10        ", { look: "over", text: "-98.16" }],
];

const Output = <M>(h: Html.H<M>) =>
  OUTPUT.flatMap((line) => [
    "\n",
    ...line.map((part) => {
      if (Predicate.isString(part)) {
        return part;
      }
      const { look, text } = part;
      return look === "group" ? h.b(text) : h.span.class(look).children(text);
    }),
  ]);

export const Agents = <M>(h: Html.H<M>) =>
  h.section.attr("id", "agents").children(
    Head(
      h,
      "Let an agent do the bookkeeping",
      "There is no AI inside reeve. What the app can do, it also offers as commands, MCP tools, and an HTTP API, so your own agent or script can work on the same budget. The app shows each change as it happens.",
    ),
    h.div.class("split").children(
      h.div
        .class("term")
        .children(
          TerminalBar(h),
          h.pre
            .attrs({ tabindex: "0", "aria-label": "Output of reeve budget show" })
            .children(h.code(CommandWords(h, "reeve budget show --month 2026-11"), ...Output(h))),
        ),
      Facts(h, [
        {
          title: "Connect over MCP",
          text: [
            "Add reeve to Claude Code, or to any other MCP client:",
            CommandLine(h, "claude mcp add reeve -- /path/to/reeve/bin/reeve mcp"),
          ],
        },
        {
          title: "Undo what it did",
          text: "An agent's changes go into the same undo history as yours.",
        },
        {
          title: "Work beside it in Pi Roam",
          text: [
            "reeve is also an app in ",
            Link(h, "https://pi.dev", "Pi Roam"),
            ", with an accountant in a chat next to your budget. It needs your approval to delete, to merge, or to do anything undo cannot take back.",
          ],
        },
      ]),
    ),
  );
