import { format, parseISO } from "date-fns";

export const shortDay = (day: string) => format(parseISO(day), "MMM d");

export const weekdayDay = (day: string) => format(parseISO(day), "EEE, MMM d");
