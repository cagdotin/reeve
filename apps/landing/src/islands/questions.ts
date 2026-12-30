export const CATEGORIES = ["reeve", "Agents", "Your data"] as const;

export interface Question {
  readonly id: string;
  readonly category: (typeof CATEGORIES)[number];
  readonly question: string;
  readonly answer: string;
}

export const QUESTIONS: readonly Question[] = [
  {
    id: "free",
    category: "reeve",
    question: "Is reeve really free?",
    answer:
      "Yes. reeve is open source under the MIT license. There is no subscription, no trial and no account, and nothing about you is sold, because nothing about you reaches us.",
  },
  {
    id: "ai",
    category: "Agents",
    question: "What does AI-native mean here?",
    answer:
      "Everything you can do in the app, an agent can do too. Each operation is defined once and served to the app, an HTTP API, MCP tools and the reeve CLI. The Steward is the agent built into reeve; any other agent gets the same tools.",
  },
  {
    id: "agents",
    category: "Agents",
    question: "Which agents can I connect?",
    answer:
      "Any MCP client, such as Claude, connects to reeve's MCP server. Agents that run commands, like Claude Code or a Grok or Telegram bot on your machine, use the reeve CLI, which ships with a skill that teaches them how.",
  },
  {
    id: "receipts",
    category: "Agents",
    question: "Can my agent add receipts?",
    answer:
      "Send your agent a photo or a screenshot of a receipt and it records the purchase, with the total split across your categories. The receipts extension goes further and keeps every line item, so you can see what you pay for milk over time.",
  },
  {
    id: "data",
    category: "Your data",
    question: "Where is my money kept?",
    answer:
      "In one SQLite file on your computer. reeve has no cloud and no sign-in. If you connect a cloud AI, it sees what it reads through reeve; use a local model if you would rather nothing leaves your machine.",
  },
  {
    id: "banks",
    category: "Your data",
    question: "Does it sync with my bank?",
    answer:
      "Yes, read-only through Enable Banking for European banks, with an application you register yourself, so your credentials stay with you. Any bank's CSV, OFX, QFX, QIF or CAMT file imports too, and reeve skips what it already has.",
  },
  {
    id: "switch",
    category: "Your data",
    question: "I use YNAB or Actual. Can I switch?",
    answer:
      "Export your transactions from either as CSV or OFX and import them; reeve skips duplicates. Envelope budgeting works the way Actual does it, so your habits carry over.",
  },
  {
    id: "ledger",
    category: "reeve",
    question: "Why a double-entry ledger?",
    answer:
      "Every transaction is postings that add up to zero, and categories are accounts inside the ledger. Money can't go missing between your accounts and your budget, and the budget is computed from the ledger rather than stored beside it.",
  },
];

export const ALL = "All";

export const matching = (category: string, query: string) => {
  const wanted = query.trim().toLowerCase();

  return QUESTIONS.filter(
    (item) =>
      (category === ALL || item.category === category) &&
      [item.question, item.answer].some((text) => text.toLowerCase().includes(wanted)),
  );
};
