import type { Payee, PayeeActivity } from "@reeve/contract";
import { plural } from "#components/plural";

export interface Deletion {
  readonly title: string;
  readonly consequence: string;
  readonly blocked: boolean;
}

const consequenceOf = (payees: readonly PayeeActivity[], everyone: readonly Payee[]) => {
  const counts = new Map(everyone.map(({ id, transactionCount }) => [id, transactionCount]));

  const transactions = payees.reduce(
    (sum, { id, transactionCount }) => sum + (counts.get(id) ?? transactionCount),
    0,
  );

  const rules = payees.reduce((sum, { ruleCount }) => sum + ruleCount, 0);
  const them = payees.length === 1 ? "it" : "them";

  const losing =
    rules === 0
      ? ""
      : ` ${plural(rules, "rule")} naming ${them} will be deleted, or lose ${them} from a list of payees.`;

  return `${plural(transactions, "transaction")} on every account will have no payee.${losing} You can undo this.`;
};

export const deletionOf = (
  payees: readonly PayeeActivity[],
  everyone: readonly Payee[],
): Deletion => {
  const scheduled = payees.flatMap((payee) => (payee.scheduled ? [payee.name] : []));
  const [only] = payees;

  return {
    title: `Delete ${payees.length === 1 ? (only?.name ?? "") : `${payees.length} payees`}?`,
    blocked: scheduled.length > 0,
    consequence:
      scheduled.length > 0
        ? `${scheduled.join(", ")} ${scheduled.length === 1 ? "is" : "are"} used by a schedule. Change the schedule first.`
        : consequenceOf(payees, everyone),
  };
};
