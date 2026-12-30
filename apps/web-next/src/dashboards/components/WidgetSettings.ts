import { Widget, WidgetConfig } from "@reeve/contract/catalog";
import { Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { Dialog } from "@reeve/ui-next/dialog";
import { LabeledField } from "@reeve/ui-next/field";
import { TextInput } from "@reeve/ui-next/input";
import { ChoiceSelect } from "@reeve/ui-next/select";
import { TextArea } from "@reeve/ui-next/textarea";
import { describeFailure, FailureSchema } from "#api/failure";
import { OpenBook } from "#books/components/OpenBook";
import { notifyFailure } from "#toasts/services/Notify";
import { UpdateWidget } from "../services/UpdateWidget.ts";
import {
  ALIGNMENTS,
  configFrom,
  draftOf,
  FONT_SIZES,
  isAlign,
  WidgetDraftSchema,
} from "../widget-draft.ts";
import { specOf } from "../widget-specs.ts";

const WidgetSettingsMessage = UiSchema.TaggedEnum({
  Opened: { draft: WidgetDraftSchema },
  UpdatedTitle: { title: Schema.String },
  UpdatedField: { key: Schema.String, value: Schema.String },
  PickedFontSize: { fontSize: Schema.String },
  UpdatedContent: { content: Schema.String },
  PickedAlign: { align: Schema.String },
  Submitted: {},
  Closed: {},
  FailedUpdateWidget: FailureSchema.fields,
});

export const WidgetSettingsEvents = UiSchema.TaggedEnum({ Closed: {} });

const LINE = "flex items-center gap-2 text-sm text-muted-foreground";

export const WidgetSettings = Html.component({
  name: "WidgetSettings",
  props: Schema.Struct({
    open: Schema.Boolean,
    widget: Widget,
    config: WidgetConfig,
    usualTitle: Schema.String,
  }),
  model: WidgetDraftSchema,
  message: WidgetSettingsMessage,
  events: WidgetSettingsEvents,
  reads: { book: OpenBook },
}).make({
  init: ({ props }) => draftOf(props.config, specOf(props.widget.type)),
  onPropsChange: ({ config, open, widget }, previous) =>
    open && !previous.open
      ? WidgetSettingsMessage.Opened({ draft: draftOf(config, specOf(widget.type)) })
      : undefined,
  update: {
    Opened: ($, { draft }) => $.set(draft),
    UpdatedTitle: ($, { title }) => $.evolve({ title }),
    UpdatedField: ($, { key, value }) =>
      $.evolve({ fields: (fields) => ({ ...fields, [key]: value }) }),
    PickedFontSize: ($, { fontSize }) => $.evolve({ fontSize }),
    UpdatedContent: ($, { content }) => $.evolve({ content }),
    PickedAlign: ($, { align }) => (isAlign(align) ? $.evolve({ align }) : $.model),
    Submitted: ($) => {
      const { config, widget } = $.props;

      return $.emit(WidgetSettingsEvents.Closed()).run(
        UpdateWidget.make({
          params: { book: $.reads.book.id, id: widget.id },
          payload: { config: configFrom(config, specOf(widget.type), $.model) },
        }).pipe(
          Command.match({
            onSuccess: () => WidgetSettingsMessage.Closed(),
            onFailure: (problem) =>
              WidgetSettingsMessage.FailedUpdateWidget(describeFailure(problem)),
          }),
        ),
      );
    },
    Closed: ($) => $.emit(WidgetSettingsEvents.Closed()),
    FailedUpdateWidget: ($, problem) => $.run(notifyFailure(problem)),
  },
  view: (h, draft) => {
    const { open, usualTitle, widget } = h.props;
    const spec = specOf(widget.type);
    const isText = spec?.kind === "text";

    return Dialog(h, {
      key: "settings",
      open,
      title: "Widget settings",
      class: "max-w-lg",
      panelClass: "grid gap-4",
      onClose: WidgetSettingsMessage.Closed(),
      onSubmit: WidgetSettingsMessage.Submitted(),
      children: [
        isText
          ? null
          : LabeledField(h, "Title", (id) =>
              TextInput(h, {
                id,
                autofocus: true,
                placeholder: usualTitle,
                value: draft.title,
                onUpdate: (title) => WidgetSettingsMessage.UpdatedTitle({ title }),
              }),
            ),
        ...(spec?.fields ?? []).map(({ key, label, max, min }) =>
          h.div
            .key(key)
            .class("contents")
            .children(
              LabeledField(h, label, (id) =>
                TextInput(h, {
                  id,
                  type: "number",
                  required: true,
                  min,
                  max,
                  step: 1,
                  value: draft.fields[key] ?? "",
                  onUpdate: (value) => WidgetSettingsMessage.UpdatedField({ key, value }),
                }),
              ),
            ),
        ),
        spec?.fontSize === undefined
          ? null
          : h.div.class(LINE).children(
              "Font size",
              ChoiceSelect(h, {
                key: "font-size",
                props: {
                  label: "Font size",
                  class: "w-auto min-w-20",
                  items: FONT_SIZES,
                  value: draft.fontSize,
                },
                onEmit: {
                  Picked: ({ value }) => WidgetSettingsMessage.PickedFontSize({ fontSize: value }),
                },
              }),
            ),
        isText
          ? TextArea(h, {
              label: "Markdown",
              class: "min-h-48 font-mono text-xs",
              value: draft.content,
              onUpdate: (content) => WidgetSettingsMessage.UpdatedContent({ content }),
            })
          : null,
        isText
          ? h.div.class(LINE).children(
              "Align",
              ChoiceSelect(h, {
                key: "align",
                props: {
                  label: "Align",
                  class: "w-auto min-w-28",
                  items: ALIGNMENTS,
                  value: draft.align,
                },
                onEmit: {
                  Picked: ({ value }) => WidgetSettingsMessage.PickedAlign({ align: value }),
                },
              }),
            )
          : null,
      ],
      footer: [
        Button(h, { variant: "ghost" })
          .on("click", WidgetSettingsMessage.Closed())
          .children("Cancel"),
        Button(h, { type: "submit" }).children("Save"),
      ],
    });
  },
});
