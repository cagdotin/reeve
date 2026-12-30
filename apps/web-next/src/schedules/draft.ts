import type { DiscoveredSchedule } from "@reeve/contract/catalog";
import type { ScheduleDraft } from "./form.ts";

export const draftOf = ({
  accountId,
  amount,
  amountOp,
  date,
  dateOp,
  payee,
}: DiscoveredSchedule): ScheduleDraft => ({
  payee,
  account: accountId,
  amount,
  amountOp,
  date: date.start,
  dateOp,
  frequency: date.frequency,
  interval: date.interval,
  patterns: date.patterns ?? [],
});
