import { ChartPie, Search, ShieldCheck, TrendingUp } from "lucide";

export const SAMPLES = [
  {
    id: "receipt",
    title: "Receipt from Corner Grocer",
    group: "Today",
    file: { name: "corner-grocer.jpg", size: "1.2 MB" },
    ask: "Add this one.",
    answer:
      "Added **Corner Grocer, $64.20** on Nov 2, split into **Food $52.70** and **General $11.50**.\n\nYour bank had already synced the card payment this morning, so I matched it instead of adding a second one. Undo it any time.",
  },
  {
    id: "december",
    title: "Budget December",
    group: "Today",
    file: null,
    ask: "Fund December like November, but move $100 from Fun to Rainy Day Savings.",
    answer:
      "Done. December has **$3,450** budgeted:\n\n1. Bills $1,450, Food $450, Dining out $180, Transport $120, General $200\n2. Fun **$50** (was $150)\n3. Rainy Day Savings **$1,000** (was $900)\n\nNothing is left to budget.",
  },
  {
    id: "dining",
    title: "Dining out this year",
    group: "Yesterday",
    file: null,
    ask: "How much have we spent eating out since June?",
    answer:
      "**$465.92** from June to November, about **$78 a month**, all at Noodle House. You budget $180 a month for it, so the category has been carrying money forward.",
  },
] as const;

export const IDEAS = [
  { icon: Search, title: "Categorize this week", ask: "Categorize everything from this week" },
  { icon: ChartPie, title: "Why is Food over?", ask: "Why is Food over budget this month?" },
  {
    icon: TrendingUp,
    title: "Forecast to March",
    ask: "Where will Everyday Checking be in March?",
  },
  {
    icon: ShieldCheck,
    title: "Find subscriptions",
    ask: "Find subscriptions I might have forgotten",
  },
];

export const answerTo = (ask: string, files: readonly { readonly name: string }[]) => {
  const read =
    files.length === 0
      ? ""
      : `I've read ${files.map(({ name }) => `**${name}**`).join(" and ")}.\n\n`;

  return `${read}I'd read your ledger for "${ask.slice(0, 60)}", make the change as one undoable step and tell you exactly what moved.\n\nThis chat is a preview. In reeve, the Steward runs the same operations as the app on your own book.`;
};
