import type { ScheduleActivity } from "@reeve/contract/catalog";
import { plural } from "#components/plural";

export const deletionText = ({
  categoryId,
  linkedTransactions,
  notes,
}: Pick<ScheduleActivity, "categoryId" | "linkedTransactions" | "notes">) => {
  const gives = categoryId === null && notes === null ? "." : " or getting its category and notes.";

  const kept =
    linkedTransactions === 0
      ? "No transaction is linked to it."
      : `${plural(linkedTransactions, "linked transaction")} stay in your accounts as they are.`;

  return `The schedule and the rule behind it are deleted, so new transactions stop being linked to it${gives} ${kept} To keep its history without its coming dates, complete it instead. You can undo this.`;
};
