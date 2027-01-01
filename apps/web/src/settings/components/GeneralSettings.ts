import { FEATURES } from "@reeve/contract/features";
import { Schema } from "effect";
import { Command, Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { TextInput } from "@reeve/ui/input";
import { ChoiceSelect } from "@reeve/ui/select";
import { Switch } from "@reeve/ui/switch";
import { writeTo } from "#api/book-data";
import { UpdateBook } from "#api/operations";
import { OpenBook } from "#books/components/OpenBook";
import {
  BUDGET_TYPES,
  changeOf,
  DATE_FORMATS,
  NUMBER_FORMATS,
  readTyped,
  resetsOnFailure,
  SettingsChangeSchema,
  TextSettingSchema,
  WEEKDAYS,
} from "../changes.ts";
import type { SettingsChange, TextSetting } from "../changes.ts";
import { Group, Groups, Row } from "./layout.ts";

const DraftSchema = Schema.NullOr(Schema.String);

const GeneralSettingsMessage = UiSchema.TaggedEnum({
  ChangedSetting: { change: SettingsChangeSchema },
  UpdatedText: { setting: TextSettingSchema, text: Schema.String },
  LeftText: { setting: TextSettingSchema },
  SettledText: { setting: TextSettingSchema, saved: Schema.Boolean },
});

const changed = (change: SettingsChange) => GeneralSettingsMessage.ChangedSetting({ change });

const GeneralSettingsDefinition = Html.component({
  name: "GeneralSettings",
  model: Schema.Struct({ name: DraftSchema, currency: DraftSchema, categoryDepth: DraftSchema }),
  message: GeneralSettingsMessage,
  reads: { book: OpenBook },
});

const DEPTH_INPUT = { type: "number", inputMode: "numeric", min: 1, max: 9, step: 1 } as const;

const textField = GeneralSettingsDefinition.fragment(
  (h, setting: TextSetting, label: string, draft: string | null) => {
    const field = {
      label,
      value: draft ?? String(h.reads.book.settings[setting]),
      onUpdate: (text: string) => GeneralSettingsMessage.UpdatedText({ setting, text }),
      onLeave: GeneralSettingsMessage.LeftText({ setting }),
    };
    return TextInput(h, setting === "categoryDepth" ? { ...field, ...DEPTH_INPUT } : field);
  },
);

export const GeneralSettings = GeneralSettingsDefinition.make({
  init: () => ({ name: null, currency: null, categoryDepth: null }),
  update: {
    ChangedSetting: ($, { change }) =>
      $.run(UpdateBook.make(writeTo($.reads.book, change)).pipe(Command.asNoop)),
    UpdatedText: ($, { setting, text }) => $.evolve({ [setting]: text }),
    LeftText: ($, { setting }) => {
      const text = $.model[setting];
      if (text === null) {
        return $.model;
      }
      const typed = readTyped(setting, text, $.reads.book.settings);
      if (typed.kind === "save") {
        return $.run(
          UpdateBook.make(writeTo($.reads.book, typed.change)).pipe(
            Command.map((done) =>
              GeneralSettingsMessage.SettledText({ setting, saved: !Component.isNoop(done) }),
            ),
            Command.afterRefetch("5 seconds"),
          ),
        );
      }
      return typed.kind === "reset" ? $.evolve({ [setting]: null }) : $.model;
    },
    SettledText: ($, { saved, setting }) =>
      saved || resetsOnFailure(setting) ? $.evolve({ [setting]: null }) : $.model,
  },
  view: (h, model) => {
    const { file, settings } = h.reads.book;
    const choice = (label: string, choices: typeof WEEKDAYS, value: string) =>
      ChoiceSelect(h, {
        key: label,
        items: choices,
        value,
        label,
        onPick: (picked) => changed(changeOf(choices, picked)),
      });

    return Groups(h, [
      Group(h, "Book", [
        Row(h, { label: "Name", control: textField(h, "name", "Name", model.name) }),
        Row(h, {
          label: "Currency",
          hint: "An ISO code such as USD or EUR; for display only.",
          control: textField(h, "currency", "Currency", model.currency),
        }),
        Row(h, {
          label: "File",
          hint: "The whole book is this one SQLite file.",
          control: h.code
            .class("block min-w-0 truncate text-xs text-muted-foreground")
            .attr("title", file)
            .children(file),
        }),
      ]),
      Group(h, "Budget", [
        Row(h, {
          label: "Budget type",
          hint: "Envelope budgets the money you have; tracking plans income and spending. Each keeps its own amounts.",
          control: choice("Budget type", BUDGET_TYPES, settings.budgetType),
        }),
        Row(h, {
          label: "Category nesting depth",
          hint: "How many levels categories may nest inside a group; 1 keeps them flat. It cannot go below the deepest nesting the book has.",
          control: textField(h, "categoryDepth", "Category nesting depth", model.categoryDepth),
        }),
      ]),
      Group(h, "Numbers and dates", [
        Row(h, {
          label: "Number format",
          control: choice("Number format", NUMBER_FORMATS, settings.numberFormat),
        }),
        Row(h, {
          label: "Hide decimal places",
          control: Switch(h, {
            label: "Hide decimal places",
            checked: settings.hideFraction,
            onToggle: (hideFraction) => changed({ hideFraction }),
          }),
        }),
        Row(h, {
          label: "Date format",
          control: choice("Date format", DATE_FORMATS, settings.dateFormat),
        }),
        Row(h, {
          label: "First day of the week",
          control: choice("First day of the week", WEEKDAYS, String(settings.firstDayOfWeek)),
        }),
      ]),
      FEATURES.purchases
        ? Group(h, "Receipts", [
            Row(h, {
              label: "Apply receipts automatically",
              hint: "A receipt splits its transaction by category as soon as it adds up, every line has a category and one transaction pays only it. While this is off, a receipt is only linked to its transaction. Transactions you split by hand, and receipts that were ready before you turned this on, are left for you to apply.",
              control: Switch(h, {
                label: "Apply receipts automatically",
                checked: settings.autoApplyReceipts,
                onToggle: (autoApplyReceipts) => changed({ autoApplyReceipts }),
              }),
            }),
          ])
        : null,
    ]);
  },
});
