import { Schema } from "effect";
import type { ThemeConfig, ThemeScheme } from "@reeve/ui/theme";

export const ThemeChoiceSchema = Schema.Literals(["light", "dark", "system"]);

type ThemeChoice = typeof ThemeChoiceSchema.Type;

export const isThemeChoice = Schema.is(ThemeChoiceSchema);

export const shownTheme = (choice: ThemeChoice, systemDark: boolean): ThemeScheme => {
  if (choice !== "system") {
    return choice;
  }
  return systemDark ? "dark" : "light";
};

const PAGE_COLORS = { light: "#ffffff", dark: "#131419" } as const;

const isLiteral = (color: string | undefined): color is string =>
  color !== undefined && !color.includes("var(");

export const pageColors = (theme: ThemeConfig) => ({
  light: isLiteral(theme.light?.background) ? theme.light.background : PAGE_COLORS.light,
  dark: isLiteral(theme.dark?.background) ? theme.dark.background : PAGE_COLORS.dark,
});
