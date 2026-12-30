import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { ToggleGroup } from "@reeve/ui-next/toggle-group";
import { Theme, ThemeMessage } from "#theme/components/Theme";
import { isThemeChoice } from "#theme/theme";
import { Group, Groups, Row } from "./layout.ts";

const THEMES = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

const AppearanceSettingsMessage = UiSchema.TaggedEnum({ PickedTheme: { value: Schema.String } });

export const AppearanceSettings = Html.component({
  name: "AppearanceSettings",
  model: Schema.Null,
  message: AppearanceSettingsMessage,
  reads: { theme: Theme },
}).make({
  init: () => null,
  update: ($, { value }) =>
    isThemeChoice(value) ? $.send(Theme, ThemeMessage.ChoseTheme({ choice: value })) : $.model,
  view: (h) =>
    Groups(h, [
      Group(h, "Theme", [
        Row(h, {
          label: "Appearance",
          hint: "Light, dark, or whichever your system is using.",
          control: ToggleGroup(h, {
            key: "theme",
            label: "Appearance",
            value: h.reads.theme.choice,
            items: THEMES,
            class: "rounded-lg bg-muted p-0.5",
            itemClass:
              "h-7 min-w-7 px-3 sm:h-7 sm:min-w-7 data-pressed:bg-background data-pressed:shadow-xs",
            onPick: (value) => AppearanceSettingsMessage.PickedTheme({ value }),
          }),
        }),
      ]),
    ]),
});
