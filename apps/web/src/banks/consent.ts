import type { BankConnection } from "@reeve/contract/catalog";
import { parseISO } from "date-fns";
import { DateTime, Duration } from "effect";

const RENEW_WITHIN = Duration.toMillis("14 days");

const DAY = Duration.toMillis("1 day");

export const currentMillis = () => DateTime.toEpochMillis(DateTime.nowUnsafe());

const millisLeft = (validUntil: string, now: number) => parseISO(validUntil).getTime() - now;

export const consentLabel = (
  { status, validUntil }: Pick<BankConnection, "status" | "validUntil">,
  now: number,
): string => {
  if (status === "pending") {
    return "Waiting for your approval";
  }

  if (status === "expired") {
    return "Consent ended";
  }

  if (validUntil === null) {
    return "Consent active";
  }

  const days = Math.ceil(millisLeft(validUntil, now) / DAY);

  return `Consent ends ${parseISO(validUntil).toLocaleDateString()} (${days} days)`;
};

export const isRenewable = (
  { status, validUntil }: Pick<BankConnection, "status" | "validUntil">,
  now: number,
): boolean =>
  status === "expired" ||
  (status === "active" && validUntil !== null && millisLeft(validUntil, now) < RENEW_WITHIN);

export const hasUnlinked = (
  { accounts, status }: Pick<BankConnection, "accounts" | "status">,
  linked: number,
): boolean => status === "active" && linked < accounts.length;
