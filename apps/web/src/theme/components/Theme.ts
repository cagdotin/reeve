import { Effect, Schema, Stream } from "effect";
import { DEFAULT_THEME } from "@reeve/ui/theme";
import { Subscription, UiSchema } from "effect/ui";
import { Html, HtmlSubscription } from "effect/ui/html";
import { SavePreference } from "#preferences/services/SavePreference";
import { DARK_QUERY } from "#shell/services/Viewport";
import { Look } from "../services/Look.ts";
import { pageColors, shownTheme, ThemeChoiceSchema } from "../theme.ts";

export const ShellSchema = Schema.Literals(["full", "quiet"]);

const LookSchema = Schema.Struct({
  revision: Schema.Finite,
  shell: ShellSchema,
  pageColors: Schema.Struct({ light: Schema.String, dark: Schema.String }),
});

export const ThemeMessage = UiSchema.TaggedEnum({
  ChoseTheme: { choice: ThemeChoiceSchema },
  ChangedSystemTheme: { dark: Schema.Boolean },
  ChangedLook: { look: LookSchema },
});

export const Theme = Html.component({
  name: "Theme",
  props: Schema.Struct({
    initial: ThemeChoiceSchema,
    initialSystemDark: Schema.Boolean,
    initialShell: ShellSchema,
  }),
  model: Schema.Struct({
    choice: ThemeChoiceSchema,
    systemDark: Schema.Boolean,
    look: LookSchema,
  }),
  message: ThemeMessage,
  shares: {
    value: ({ model }) => {
      const shown = shownTheme(model.choice, model.systemDark);
      return {
        choice: model.choice,
        shown,
        revision: model.look.revision,
        shell: model.look.shell,
        pageColor: model.look.pageColors[shown],
      };
    },
    receives: ["ChoseTheme"],
  },
}).make({
  init: ($) => ({
    choice: $.props.initial,
    systemDark: $.props.initialSystemDark,
    look: { revision: 0, shell: $.props.initialShell, pageColors: pageColors(DEFAULT_THEME) },
  }),
  update: {
    ChoseTheme: ($, { choice }) =>
      $.evolve({ choice }).run(SavePreference.make({ name: "theme", value: choice })),
    ChangedSystemTheme: ($, { dark }) => $.evolve({ systemDark: dark }),
    ChangedLook: ($, { look }) => $.evolve({ look }),
  },
  subscriptions: () => [
    HtmlSubscription.onMediaQuery(DARK_QUERY, (dark) => ThemeMessage.ChangedSystemTheme({ dark })),
    Subscription.make("look", [], () =>
      Stream.unwrap(
        Effect.gen(function* followLook() {
          const { painted } = yield* Look;
          return painted.pipe(
            Stream.map(({ revision, theme }) =>
              ThemeMessage.ChangedLook({
                look: {
                  revision,
                  shell: theme.style?.shell ?? "full",
                  pageColors: pageColors(theme),
                },
              }),
            ),
          );
        }),
      ),
    ),
  ],
});
