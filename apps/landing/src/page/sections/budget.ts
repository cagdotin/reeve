import type { Html } from "effect/ui/html";
import { Details, Facts, Head } from "../pieces.ts";

export const Budget = <M>(h: Html.H<M>) =>
  h.section.attr("id", "budget").children(
    Head(
      h,
      "Budget the money you have",
      "Give each category an amount for the month. Spending counts against it, and whatever you do not spend carries into the next month. A category that runs over turns red.",
    ),
    Details(h, [
      {
        picture: {
          name: "cover",
          alt: "A dialog that covers Shopping's overspending from Groceries.",
          width: 762,
          height: 504,
        },
        isDialog: true,
        title: "Cover what ran over",
        text: "Pick another category to pay for it. If you leave it, the amount comes out of what you can budget next month.",
      },
      {
        picture: {
          name: "target",
          alt: "The target editor: save 1,800.00 by March 2027, which budgets 120.00 in December 2026.",
          width: 1100,
          height: 938,
        },
        title: "Set a target",
        text: "Save 1,800 by March, put aside the same amount every month, or cover a scheduled bill. reeve works out what the category needs each month.",
      },
    ]),
    Facts(h, [
      {
        title: "Subcategories",
        text: "Nest categories inside each other. Each keeps its own balance, and the parent shows the total.",
      },
      {
        title: "Money for next month",
        text: "Hold part of this month's income, so the next month starts with it.",
      },
      {
        title: "Month-end leftovers",
        text: "Keep what a category has left, give it back to the budget, or send it to another category.",
      },
      {
        title: "Several months at once",
        text: "Put months beside each other, and budget ahead or copy last month.",
      },
      {
        title: "The payments behind a figure",
        text: "Open what a category spent and see each transaction in it.",
      },
      {
        title: "Tracking budget",
        text: "If you would rather plan income and spending than divide up money you have, switch the budget type.",
      },
    ]),
  );
