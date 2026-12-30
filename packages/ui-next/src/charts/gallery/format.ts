const plain = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });

const whole = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });

export const money = (amount: number) => plain.format(amount / 100);

export const shortMoney = (amount: number) =>
  Math.abs(amount) < 1_000_000 ? whole.format(amount / 100) : compact.format(amount / 100);

const MONTH_NAMES = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

export const dateLabel = (date: string) => {
  const [year = "", month = "", day] = date.split("-");
  const name = MONTH_NAMES[Number(month) - 1] ?? "";

  return day === undefined ? `${name} ${year.slice(2)}` : `${name} ${Number(day)}`;
};
