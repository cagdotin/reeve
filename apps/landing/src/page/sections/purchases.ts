import type { Html } from "effect/ui/html";
import { AppWindow, Details, Facts, Head } from "../pieces.ts";

export const Purchases = <M>(h: Html.H<M>) =>
  h.section.attr("id", "purchases").children(
    Head(
      h,
      "More than a budget",
      "Your bank knows that you paid a shop 22.52. The receipt knows it was coffee, apples, and dish soap. reeve keeps both, so you can follow your money down to the things you bought.",
    ),
    AppWindow(h, {
      name: "receipt",
      alt: "A receipt from Green Grocer with five lines, its photo, and the payment of 22.52 that it belongs to.",
      height: 1480,
    }),
    Details(h, [
      {
        picture: {
          name: "price",
          alt: "The price of coffee beans, rising from 8.27 in August to 9.26 in December 2026.",
          width: 1100,
          height: 933,
        },
        title: "Watch what things cost",
        text: "reeve remembers what you paid for each product, when, and in which store.",
      },
      {
        picture: {
          name: "items",
          alt: "Spending on items by category: food, coffee and drinks, and household goods.",
          width: 1100,
          height: 933,
        },
        title: "See what you really buy",
        text: "Add up your items by kind, by product, or by store.",
      },
    ]),
    Facts(h, [
      {
        title: "One receipt, several categories",
        text: "reeve finds the payment a receipt belongs to, and splits it between groceries, household, and whatever else you bought.",
      },
      {
        title: "Less typing",
        text: "An agent that can read pictures can enter a receipt from its photo. You can also type it in yourself.",
      },
      {
        title: "Next: your portfolio",
        text: "Portfolio tracking is planned, so that what you invest sits beside what you spend. It is not in reeve yet.",
      },
    ]),
  );
