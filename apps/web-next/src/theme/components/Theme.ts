import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html, HtmlHead, HtmlSubscription } from "effect/ui/html";
import { SavePreference } from "#preferences/services/SavePreference";
import { PAGE_COLORS, shownTheme, ThemeChoiceSchema } from "../theme.ts";

export const ThemeMessage = UiSchema.TaggedEnum({
  ChoseTheme: { choice: ThemeChoiceSchema },
  ChangedSystemTheme: { dark: Schema.Boolean },
});

export const Theme = Html.component({
  name: "Theme",
  props: Schema.Struct({ initial: ThemeChoiceSchema, initialSystemDark: Schema.Boolean }),
  model: Schema.Struct({ choice: ThemeChoiceSchema, systemDark: Schema.Boolean }),
  message: ThemeMessage,
  shares: {
    value: ({ model }) => ({
      choice: model.choice,
      shown: shownTheme(model.choice, model.systemDark),
    }),
    receives: ["ChoseTheme"],
  },
}).make({
  init: ($) => ({ choice: $.props.initial, systemDark: $.props.initialSystemDark }),
  update: {
    ChoseTheme: ($, { choice }) =>
      $.evolve({ choice }).run(SavePreference.make({ name: "theme", value: choice })),
    ChangedSystemTheme: ($, { dark }) => $.evolve({ systemDark: dark }),
  },
  subscriptions: () => [
    HtmlSubscription.onMediaQuery("(prefers-color-scheme: dark)", (dark) =>
      ThemeMessage.ChangedSystemTheme({ dark }),
    ),
  ],
  head: ({ model }) => {
    const shown = shownTheme(model.choice, model.systemDark);

    return [
      HtmlHead.htmlClass(shown === "dark" ? "dark" : ""),
      HtmlHead.meta({ name: "theme-color", content: PAGE_COLORS[shown] }),
    ];
  },
});
