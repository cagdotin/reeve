import { Effect } from "effect";
import { Command } from "effect/ui";

const KEY = "reeve:theme";

export class SwitchTheme extends Command.Service<SwitchTheme>()("landing/SwitchTheme", {}) {
  static readonly layerBrowser = this.toLayer(() =>
    Effect.sync(() => {
      const isDark = document.documentElement.classList.toggle("dark");
      const followsTheSystem = matchMedia("(prefers-color-scheme: dark)").matches === isDark;
      const chosen = isDark ? "dark" : "light";
      document.defaultView?.localStorage.setItem(KEY, followsTheSystem ? "system" : chosen);
    }).pipe(Effect.catchDefect(() => Effect.void)),
  );
}
