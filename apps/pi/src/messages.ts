import { reevePlugin } from "./plugin.ts";

export const messages = reevePlugin.messages({
  en: {
    title: "reeve",
    budget: "Budget",
    ledger: "Money",
    tickRead: "See the budget",
    tickWrite: "Change the budget",
    tickManage: "Use files, whole books and bank credentials on this computer",
    loading: "Opening reeve…",
    starting: "Starting reeve…",
    chat: "Chat",
    newChat: "New chat",
    closeChat: "Close the chat",
    settings: "Settings",
    tryAgain: "Try again",
    notYours: "Ask the owner of this Pi to share the budget with you.",
    archived: "The budget is in Pi's archive. Restore it there to open it.",
    pageFailed: "reeve's page could not be loaded",
    pageFailedWhy: "Reload this page. If that does not help, restart Pi.",
    readOnly: "You can look at this budget but not change it.",
    notOffered: "reeve in Pi does not offer this.",
  },
});
