import type { Html } from "effect/ui/html";
import { AppWindow, Details, Head } from "../pieces.ts";

const KINDS = {
  "Where you stand": [
    ["Net worth", "What you own minus what you owe, over time"],
    ["Age of money", "How long money sits before it is spent"],
    ["Balance forecast", "Where balances head with your schedules"],
    ["Crossover", "When investment income covers your spending"],
    ["Monte Carlo", "How your plan holds up across many simulated futures"],
  ],
  "Where it went": [
    ["Spending", "This month against another month and your average"],
    ["Cash flow", "Income, expenses and transfers by period"],
    ["Budget analysis", "Budgeted, spent and the balance over time"],
    ["Sankey", "Income flowing into groups and categories"],
    ["Calendar", "Money in and out on each day"],
  ],
  "Make your own": [
    ["Custom report", "Group, split and graph transactions any way"],
    ["Summary", "One figure: a sum or an average of what matches"],
    ["Formula", "A figure from your own spreadsheet-style formula"],
    ["Tags", "Name and color the tags your notes use"],
  ],
} as const;

export const Reports = <M>(h: Html.H<M>) =>
  h.section.attr("id", "reports").children(
    Head(
      h,
      "See where the money went",
      "Put the reports you look at most on a dashboard, beside your account balances and the bills that are coming. You can make as many dashboards as you like.",
    ),
    AppWindow(h, {
      name: "dashboard",
      alt: "A dashboard with net worth, cash flow, categories, monthly spending, and age of money.",
      height: 1640,
    }),
    Details(h, [
      {
        picture: {
          name: "spending",
          alt: "December 2026 spending, 141.23 below November.",
          width: 1100,
          height: 933,
        },
        title: "Compare this month with the last",
        text: "Follow spending day by day against another month, your budget, or your average.",
      },
      {
        picture: {
          name: "age",
          alt: "The age of money report, rising from about 80 days to 111.",
          width: 1100,
          height: 933,
        },
        title: "Know the age of your money",
        text: "It is how many days money sits before you spend it. Above 30 days, you are living on last month's income.",
      },
    ]),
    h.div
      .class("reports")
      .children(
        Object.entries(KINDS).map(([kind, reports]) =>
          h.section
            .key(kind)
            .children(
              h.h3(kind),
              h.ul(
                reports.map(([name, about]) =>
                  h.li.key(name).children(h.b(name), " ", h.span(about)),
                ),
              ),
            ),
        ),
      ),
  );
