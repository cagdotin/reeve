import type { BankConnection, BankLink } from "@reeve/contract/catalog";

export const connection: BankConnection = {
  id: "c1",
  bank: "Erste Bank",
  country: "AT",
  status: "active",
  validUntil: "2027-01-31T00:00:00Z",
  accounts: [
    { id: "giro", name: "Giro", iban: "AT61", currency: "EUR", identificationHash: null },
    { id: "savings", name: null, iban: "AT62", currency: null, identificationHash: null },
  ],
};

export const link: BankLink = {
  account: "a1",
  accountName: "Everyday",
  connection: "c1",
  bank: "Erste Bank",
  providerAccount: "giro",
  historyStart: "2026-10-01",
  status: "ok",
  statusMessage: null,
  lastSyncedAt: null,
  retryAfter: null,
  fetchesToday: 1,
  bankBalance: 98_650,
  bankBalanceType: "CLBD",
  bankBalanceBooked: true,
  cleared: 98_750,
};
