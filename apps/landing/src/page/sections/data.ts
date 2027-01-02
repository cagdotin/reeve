import type { Html } from "effect/ui/html";
import { Facts, Head } from "../pieces.ts";

export const Data = <M>(h: Html.H<M>) =>
  h.section.attr("id", "data").children(
    Head(
      h,
      "Your money in one file",
      "Each budget is a SQLite file in a folder on your computer. Nothing is sent anywhere unless you connect a bank, and then reeve only reads from it.",
    ),
    Facts(h, [
      {
        title: "Double-entry ledger",
        text: "Every transaction is made of parts that add up to zero, so all your money is always accounted for.",
      },
      {
        title: "Undo and redo",
        text: "Take back any of your last 100 changes to the ledger or the budget.",
      },
      {
        title: "Automatic backups",
        text: "reeve copies your budget on each day you use it and before an update changes its file. It keeps the last seven daily copies.",
      },
      {
        title: "Export",
        text: "Save your transactions as CSV, or the whole budget as a backup you can restore.",
      },
      {
        title: "Separate books",
        text: "Keep a household budget apart from your own. Each book has its own currency and formats.",
      },
      {
        title: "Private by default",
        text: "The server answers only on your computer, and refuses requests from other websites.",
      },
    ]),
  );
