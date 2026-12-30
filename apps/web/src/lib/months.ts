import { format, lastDayOfMonth, parse } from "date-fns";

export const monthLabel = (month: string) =>
  format(parse(month, "yyyy-MM", new Date()), "MMMM yyyy");

export const monthDays = (month: string) => ({
  from: `${month}-01`,
  to: format(lastDayOfMonth(parse(month, "yyyy-MM", new Date())), "yyyy-MM-dd"),
});
