import type { Html } from "effect/ui/html";
import { BANK_GUIDE } from "../links.ts";
import { AppWindow, Details, Facts, Head, Link } from "../pieces.ts";

export const Accounts = <M>(h: Html.H<M>) =>
  h.section.attr("id", "accounts").children(
    Head(
      h,
      "Keep every account in order",
      "Type transactions in, import a file from your bank, or sync with it. Rules fill in the categories, and reconciling proves that your balance is the one your bank has.",
    ),
    AppWindow(h, {
      name: "register",
      alt: "Transactions in the Checking account. A payment to Farm Shop is open beside the list, with its category and a place for its receipt.",
      height: 1480,
    }),
    Details(h, [
      {
        picture: {
          name: "import",
          alt: "Seven rows of a bank file: three are marked New and four are marked Matches.",
          width: 1008,
          height: 606,
        },
        title: "Import without duplicates",
        text: "reeve reads CSV, OFX, QFX, QIF, and CAMT files. A row that matches a transaction you already have updates it instead of adding it twice.",
      },
      {
        picture: {
          name: "rule",
          alt: "A rule: if payee is Farm Shop, then set category to Groceries.",
          width: 1100,
          height: 933,
        },
        title: "Categorize with rules",
        text: "Say once that Farm Shop is Groceries. Rules run on each transaction as it arrives, and can also rename payees, add notes, or split a payment.",
      },
      {
        picture: {
          name: "schedules",
          alt: "Upcoming bills and income with their dates and amounts.",
          width: 920,
          height: 604,
        },
        title: "See which bills are coming",
        text: "Enter rent, salary, and subscriptions once, and reeve can add them on the day they are due. It also finds payments that repeat.",
      },
      {
        picture: {
          name: "reconcile",
          alt: "The reconcile dialog, 18.90 away from the bank statement.",
          width: 762,
          height: 728,
        },
        isDialog: true,
        title: "Reconcile with your bank",
        text: "Enter the balance from your statement and clear transactions until the difference is zero. Reconciling then locks them.",
      },
    ]),
    Facts(h, [
      {
        title: "Bank sync",
        text: [
          "Fetch transactions from European banks, read only, through an application you register yourself. ",
          Link(h, BANK_GUIDE, "How to set it up"),
          ".",
        ],
      },
      {
        title: "Payees",
        text: "Merge the different names a bank gives one shop, and send later imports to the name you kept.",
      },
      {
        title: "Transfers and splits",
        text: "Link both sides of a transfer, or divide one payment between several categories.",
      },
      {
        title: "Many at once",
        text: "Select a list of transactions and give them all a category in one step.",
      },
      {
        title: "On or off the budget",
        text: "Budget from your bank accounts, cash, and cards. Keep a loan or savings outside the budget and still count it in net worth.",
      },
      {
        title: "Tags",
        text: "Mark transactions with a tag in their notes, then filter a report by it.",
      },
    ]),
  );
