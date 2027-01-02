import type { Html } from "effect/ui/html";
import { Empty } from "@reeve/ui/empty";
import { Bot, Landmark, Library } from "@reeve/ui/icons";
import type { SettingsId } from "#routes";

const ON_A_COMPUTER = {
  books: {
    icon: Library,
    title: "Books live on your computer",
    description:
      "There, reeve keeps as many as you like, backs each one up every day, and exports it as one file.",
  },
  banks: {
    icon: Landmark,
    title: "The demo has no bank",
    description:
      "On your computer, reeve can fetch transactions from your bank. Here you can import a bank file from Accounts.",
  },
  agents: {
    icon: Bot,
    title: "Agents work with reeve on your computer",
    description: "There, they reach the same book over MCP, the command line, or HTTP.",
  },
};

type OnAComputer = keyof typeof ON_A_COMPUTER;

export const needsAComputer = (section: SettingsId): section is OnAComputer =>
  section in ON_A_COMPUTER;

export const NotInTheDemo = <M>(h: Html.H<M>, section: OnAComputer) =>
  Empty(h, ON_A_COMPUTER[section]);
