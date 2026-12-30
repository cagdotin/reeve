import { TimeFrameMode } from "@reeve/contract/catalog";
import { currentMonth } from "@reeve/contract/rules";
import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { Icon } from "@reeve/ui-next/icon";
import { CalendarRange } from "@reeve/ui-next/icons";
import { Menu } from "@reeve/ui-next/menu";
import { ChoiceSelect } from "@reeve/ui-next/select";
import { OpenBook } from "#books/components/OpenBook";
import { earliestMonth, earliestQuery } from "../earliest.ts";
import {
  earlier,
  FRAME_PRESETS,
  heldOrLive,
  later,
  MODE_LABELS,
  monthChoices,
  spanOf,
  withEnd,
  withStart,
} from "../frames.ts";

export const WholeFrame = Schema.Struct({
  start: Schema.String,
  end: Schema.String,
  mode: TimeFrameMode,
});

const TimeFramePickerMessage = UiSchema.TaggedEnum({
  ClickedMode: {},
  PickedStart: { month: Schema.String },
  PickedEnd: { month: Schema.String },
  PickedPreset: { label: Schema.String },
});

export const TimeFramePickerEvents = UiSchema.TaggedEnum({ Picked: { frame: WholeFrame } });

export const TimeFramePicker = Html.component({
  name: "TimeFramePicker",
  props: Schema.Struct({ frame: WholeFrame, latest: Schema.optional(Schema.String) }),
  model: Schema.Null,
  message: TimeFramePickerMessage,
  events: TimeFramePickerEvents,
  reads: { book: OpenBook },
  queries: { earliest: earliestQuery },
}).make({
  init: () => null,
  update: ($, message) => {
    const { frame } = $.props;
    const span = spanOf(frame);

    const picked = TimeFramePickerMessage.match(message, {
      ClickedMode: () => heldOrLive(frame),
      PickedStart: ({ month }) => withStart(span, month),
      PickedEnd: ({ month }) => withEnd(span, month),
      PickedPreset: ({ label }) =>
        FRAME_PRESETS.find((preset) => preset.label === label)?.frame(
          earliestMonth($.queries.earliest) ?? span.start,
        ) ?? frame,
    });

    return $.emit(TimeFramePickerEvents.Picked({ frame: picked }));
  },
  view: (h) => {
    const { frame, latest = currentMonth() } = h.props;
    const { end, start } = spanOf(frame);
    const live = frame.mode !== "static";

    const items = monthChoices(
      earlier(earliestMonth(h.queries.earliest), start),
      later(end, latest),
    );

    return h.div.class("flex flex-wrap items-center gap-1.5").children(
      Button(h, { variant: live ? "secondary" : "outline" })
        .attr("title", live ? "The range moves with time" : "The range stays as picked")
        .on("click", TimeFramePickerMessage.ClickedMode())
        .children(MODE_LABELS[frame.mode]),
      ChoiceSelect(h, {
        key: "start",
        props: { label: "First month", class: "w-auto min-w-28", items, value: start },
        onEmit: { Picked: ({ value }) => TimeFramePickerMessage.PickedStart({ month: value }) },
      }),
      h.span.class("text-muted-foreground").children("to"),
      ChoiceSelect(h, {
        key: "end",
        props: { label: "Last month", class: "w-auto min-w-28", items, value: end },
        onEmit: { Picked: ({ value }) => TimeFramePickerMessage.PickedEnd({ month: value }) },
      }),
      Menu(h, {
        key: "ranges",
        align: "start",
        groups: [
          {
            id: "presets",
            items: FRAME_PRESETS.map(({ label }) => ({ value: label, label })),
          },
        ],
        onPick: (label) => TimeFramePickerMessage.PickedPreset({ label }),
        trigger: (trigger) =>
          trigger({
            element: Button(h, { variant: "ghost" }).children(Icon(h, CalendarRange), "Ranges"),
          }),
      }),
    );
  },
});
