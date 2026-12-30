import { Schema } from "effect";

export const ThemeChoiceSchema = Schema.Literals(["light", "dark", "system"]);

export type ThemeChoice = typeof ThemeChoiceSchema.Type;

export const isThemeChoice = Schema.is(ThemeChoiceSchema);

export const shownTheme = (choice: ThemeChoice, systemDark: boolean): "light" | "dark" => {
  if (choice !== "system") {
    return choice;
  }

  return systemDark ? "dark" : "light";
};

export const PAGE_COLORS = { light: "#ffffff", dark: "#131419" } as const;
