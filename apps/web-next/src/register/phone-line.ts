import type { RegisterRow } from "@reeve/contract";
import { otherSide } from "#figures/records";

export interface PhoneLine {
  readonly title: string;
  readonly what: string | null;
  readonly detail: string;
}

const isSaid = (text: string | null): text is string => text !== null && text !== "";

export const lineOf = (
  row: Pick<RegisterRow, "accountName" | "counterpart" | "notes" | "payee">,
  severalAccounts: boolean,
): PhoneLine => {
  const what = otherSide(row);

  return {
    title: row.payee ?? (row.counterpart.kind === "transfer" && what !== null ? what : "No payee"),
    what,
    detail: [severalAccounts ? row.accountName : null, row.notes].filter(isSaid).join(" · "),
  };
};
