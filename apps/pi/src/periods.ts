// @effect-diagnostics globalDate:off -- the plugin holds no Effect runtime.
import type { Every } from "./contract.ts";

const DAY_MS = 86_400_000;

const two = (value: number) => String(value).padStart(2, "0");

const weekOf = (day: Date) => {
  const thursday = new Date(Date.UTC(day.getFullYear(), day.getMonth(), day.getDate()));
  thursday.setUTCDate(thursday.getUTCDate() + 3 - ((thursday.getUTCDay() + 6) % 7));
  const firstDay = Date.UTC(thursday.getUTCFullYear(), 0, 1);
  const week = Math.floor((thursday.getTime() - firstDay) / DAY_MS / 7) + 1;
  return `${thursday.getUTCFullYear()}-W${two(week)}`;
};

export const periodOf = (every: Exclude<Every, "off">, now: Date) =>
  every === "weekly" ? weekOf(now) : `${now.getFullYear()}-${two(now.getMonth() + 1)}`;
