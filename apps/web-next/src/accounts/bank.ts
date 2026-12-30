import type { BankLink, BankSyncResult } from "@reeve/contract/catalog";
import { DateTime } from "effect";

export const bankDifference = ({
  bankBalance,
  bankBalanceBooked,
  cleared,
}: BankLink): number | null =>
  bankBalance === null || !bankBalanceBooked ? null : cleared - bankBalance;

export const syncSummary = ({ added, conflicts, dismissed, updated }: BankSyncResult): string =>
  [
    `${added} new`,
    `${updated} updated`,
    ...(dismissed > 0 ? [`${dismissed} left out`] : []),
    ...(conflicts > 0 ? [`${conflicts} to check`] : []),
  ].join(", ");

export const lastFetched = ({ lastSyncedAt }: BankLink): string =>
  lastSyncedAt === null
    ? "Not fetched yet"
    : `Last fetched ${DateTime.toDate(DateTime.makeUnsafe(lastSyncedAt)).toLocaleString()}`;

const RETRY = "bank-retry:";

export const retryToast = (account: string): string => `${RETRY}${account}`;

export const accountToRetry = (toast: string): string | null =>
  toast.startsWith(RETRY) ? toast.slice(RETRY.length) : null;
