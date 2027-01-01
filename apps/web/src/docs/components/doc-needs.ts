import type { Component } from "effect/ui";
import type { AddAccount } from "./AddAccount.ts";
import type { BankKey } from "./BankKey.ts";
import type { BankLinks } from "./BankLinks.ts";
import type { MermaidDiagram } from "./MermaidDiagram.ts";
import type { NameBook } from "./NameBook.ts";
import type { SetupProgress } from "./SetupProgress.ts";
import type { StarterCategories } from "./StarterCategories.ts";

export type DocNeeds =
  | Component.Requirements<typeof AddAccount>
  | Component.Requirements<typeof BankKey>
  | Component.Requirements<typeof BankLinks>
  | Component.Requirements<typeof MermaidDiagram>
  | Component.Requirements<typeof NameBook>
  | Component.Requirements<typeof SetupProgress>
  | Component.Requirements<typeof StarterCategories>;
