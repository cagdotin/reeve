import { Icon } from "@reeve/ui-next/icon";
import { Effect, Schema } from "effect";
import { Command, Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Monitor, Moon, Sun } from "lucide";

const ThemeSchema = Schema.Literals(["system", "light", "dark"]);

const THEMES = [
  { value: "system", label: "System", icon: Monitor },
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
] as const;

const ThemeMessage = UiSchema.TaggedEnum({ PickedTheme: { theme: ThemeSchema } });

export const PaintTheme = Command.make(
  "PaintTheme",
  { args: { theme: ThemeSchema } },
  ({ theme }) =>
    Effect.sync(() => {
      const dark =
        theme === "system"
          ? globalThis.matchMedia("(prefers-color-scheme: dark)").matches
          : theme === "dark";

      document.documentElement.classList.toggle("dark", dark);

      return Component.noop;
    }),
);

export const ThemeSwitch = Html.component({
  name: "ThemeSwitch",
  model: Schema.Struct({ theme: ThemeSchema }),
  message: ThemeMessage,
}).make({
  init: () => ({ theme: "system" }),
  update: {
    PickedTheme: ($, { theme }) => $.evolve({ theme }).run(PaintTheme.make({ theme })),
  },
  view: (h, model) =>
    h.div
      .class(
        "pill-track relative flex rounded-full border bg-muted p-0.5 [--pill:var(--background)] dark:[--pill:var(--input)]",
      )
      .attrs({ role: "radiogroup", "aria-label": "Theme" })
      .children(
        THEMES.map(({ icon, label, value }) =>
          h.label
            .key(value)
            .class(
              "relative flex size-6.5 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors duration-150 after:absolute after:-inset-[3px] hover:text-foreground has-checked:pill-picked has-checked:text-foreground has-focus-visible:ring-2 has-focus-visible:ring-ring",
            )
            .attr("title", label)
            .children(
              h.input
                .class("sr-only")
                .attrs({ type: "radio", name: "theme", autocomplete: "off", "aria-label": label })
                .checked(model.theme === value)
                .on("change", ThemeMessage.PickedTheme({ theme: value })),
              Icon(h, icon, "size-3.5"),
            ),
        ),
        h.span.class("pill shadow-xs/5"),
      ),
});
