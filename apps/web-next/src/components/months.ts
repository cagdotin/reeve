import { firstDay, lastDay } from "@reeve/contract/rules";
import { format, parseISO } from "date-fns";

export const monthLabel = (month: string): string => format(parseISO(firstDay(month)), "MMMM yyyy");

export const monthDays = (month: string) => ({ from: firstDay(month), to: lastDay(month) });
