import { addMonths, monthOf } from "@reeve/contract/rules";
import { BILLS, FREELANCE, HABITS, SALARY, TRIPS } from "./household.ts";
import type { Wallet } from "./household.ts";
import { around, noise, oneOf } from "./noise.ts";

export const MONTHS = 12;

const LATEST_DAY = 28;

export interface Entry {
  readonly date: string;
  readonly wallet: Wallet;
  readonly payee: string;
  readonly category: string;
  readonly amount: number;
}

export const dayOf = (month: string, day: number) => `${month}-${String(day).padStart(2, "0")}`;

export const monthsUpTo = (today: string): readonly string[] =>
  Array.from({ length: MONTHS }, (_, index) => addMonths(monthOf(today), index - MONTHS + 1));

const billsIn = (month: string): readonly Entry[] =>
  BILLS.map(({ payee, category, amount, day, wallet }) => ({
    date: dayOf(month, day),
    wallet,
    payee,
    category,
    amount: -amount,
  }));

const habitsIn = (month: string): readonly Entry[] =>
  HABITS.flatMap(({ category, payees, times, usual, varies, wallet }) => {
    const each = around(usual, varies, `${month} ${category}`) / times;
    return Array.from({ length: times }, (_, index) => {
      const key = `${month} ${category} ${index}`;
      const part = (index + noise(`${key} day`)) / times;
      return {
        date: dayOf(month, 1 + Math.floor(part * LATEST_DAY)),
        wallet,
        payee: oneOf(payees, `${key} payee`) ?? category,
        category,
        amount: -around(each, 0.35, `${key} amount`),
      };
    });
  });

const tripsIn = (month: string, current: string): readonly Entry[] =>
  TRIPS.flatMap(({ amount, day, monthsAgo, payee }) =>
    addMonths(current, -monthsAgo) === month
      ? [{ date: dayOf(month, day), wallet: "card", payee, category: "Travel", amount: -amount }]
      : [],
  );

const incomeIn = (month: string): readonly Entry[] => {
  const salary: Entry = {
    date: dayOf(month, SALARY.day),
    wallet: "checking",
    payee: SALARY.payee,
    category: SALARY.category,
    amount: SALARY.amount,
  };
  if (noise(`${month} freelance`) < 0.4) {
    return [salary];
  }
  const freelance: Entry = {
    date: dayOf(month, FREELANCE.day),
    wallet: "checking",
    payee: FREELANCE.payee,
    category: FREELANCE.category,
    amount: around(FREELANCE.usual, 0.3, `${month} freelance amount`),
  };
  return [salary, freelance];
};

export const entriesIn = (month: string, today: string): readonly Entry[] =>
  [...incomeIn(month), ...billsIn(month), ...habitsIn(month), ...tripsIn(month, monthOf(today))]
    .filter(({ date }) => date <= today)
    .toSorted((a, b) => a.date.localeCompare(b.date));
