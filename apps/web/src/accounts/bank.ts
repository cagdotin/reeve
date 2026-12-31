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

const UNANSWERED = "The bank did not answer";

interface SyncReport {
  readonly type: "success" | "error";
  readonly title: string;
  readonly description?: string;
}

export const syncReport = (
  results: readonly BankSyncResult[],
  names: ReadonlyMap<string, string>,
): SyncReport | null => {
  const [first] = results;
  if (first === undefined) {
    return null;
  }
  const failed = results.filter(({ status }) => status !== "ok");
  if (results.length === 1) {
    return failed.length === 0
      ? { type: "success", title: `Synced: ${syncSummary(first)}` }
      : { type: "error", title: first.message ?? UNANSWERED };
  }

  const total = (count: "added" | "conflicts" | "dismissed" | "updated") =>
    results.reduce((sum, result) => sum + result[count], 0);
  const summary = syncSummary({
    ...first,
    added: total("added"),
    updated: total("updated"),
    dismissed: total("dismissed"),
    conflicts: total("conflicts"),
  });
  if (failed.length === 0) {
    return { type: "success", title: `Synced ${results.length} accounts: ${summary}` };
  }
  const reasons = Map.groupBy(failed, ({ message }) => message ?? UNANSWERED);
  return {
    type: "error",
    title: `${failed.length} of ${results.length} accounts had a problem: ${summary}`,
    description: [...reasons]
      .map(
        ([reason, of]) =>
          `${of.map(({ account }) => names.get(account) ?? "An account").join(", ")}: ${reason}`,
      )
      .join(". "),
  };
};

export const lastSynced = ({ lastSyncedAt }: BankLink): string =>
  lastSyncedAt === null
    ? "Not synced yet"
    : `Last synced ${DateTime.toDate(DateTime.makeUnsafe(lastSyncedAt)).toLocaleString()}`;

const RETRY = "bank-retry:";

export const retryToast = (accounts: readonly string[]): string => `${RETRY}${accounts.join(",")}`;

export const accountsToRetry = (toast: string): readonly string[] | null =>
  toast.startsWith(RETRY) ? toast.slice(RETRY.length).split(",") : null;
