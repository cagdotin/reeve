import type { Book } from "@reeve/contract";
import type { SettingsId } from "#routes";
import { plural } from "#components/plural";

export interface Standing {
  readonly book: Book;
  readonly books: number;
  readonly linked: number;
  readonly theme: "light" | "dark";
}

export const standingOf = (
  section: SettingsId,
  { book, books, linked, theme }: Standing,
): string => {
  const standings: Record<SettingsId, string> = {
    general: `${book.settings.name}, ${book.settings.budgetType} budget`,
    books: `${plural(books, "book")} on this computer`,
    banks: linked === 0 ? "No bank linked" : plural(linked, "linked account"),
    appearance: theme === "dark" ? "Night" : "Day",
    agents: "Let an agent work on this budget",
  };

  return standings[section];
};
