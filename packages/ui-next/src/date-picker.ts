import { DateTime, Option, Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { DatePicker as KitDatePicker } from "effect/ui/kit";
import { Calendar, ChevronLeft, ChevronRight } from "lucide";
import { Button } from "./button.ts";
import { cn } from "./cn.ts";
import { Icon } from "./icon.ts";
import { Input, inputClass } from "./input.ts";
import { FADE, layerClass, PANEL } from "./layer.ts";

const DAY_BUTTON =
  "relative flex size-(--cell-size) text-base sm:text-sm items-center justify-center rounded-lg text-foreground not-in-data-selected:hover:bg-accent disabled:pointer-events-none disabled:opacity-64 [&_svg:not([class*='opacity-'])]:opacity-80 [&_svg:not([class*='size-'])]:size-4.5 sm:[&_svg:not([class*='size-'])]:size-4 [&_svg]:pointer-events-none [&_svg]:shrink-0 data-selected:bg-primary data-selected:text-primary-foreground data-outside-month:text-muted-foreground/72 outline-none focus-visible:z-1 focus-visible:ring-[3px] focus-visible:ring-ring/50";

const TODAY =
  "after:pointer-events-none after:absolute after:bottom-1 after:start-1/2 after:z-1 after:size-[3px] after:-translate-x-1/2 after:rounded-full after:bg-primary data-selected:after:bg-background";

const START = DateTime.makeUnsafe(0);

const midnight = (day: string): DateTime.Utc =>
  Option.getOrElse(DateTime.make(`${day.slice(0, 10)}T00:00:00Z`), () => START);

const dayOf = (date: DateTime.Utc): string => DateTime.formatIsoDateUtc(date);

const DatePickerMessage = UiSchema.TaggedEnum({
  PickedDate: { date: Schema.NullOr(Schema.DateTimeUtc) },
  RequestedOpen: {},
  RequestedClose: {},
  RequestedMonth: { month: Schema.DateTimeUtc },
});

export const DatePickerEvents = UiSchema.TaggedEnum({
  Picked: { day: Schema.NullOr(Schema.String) },
});

export const DatePicker = Html.component({
  name: "DayPicker",
  props: Schema.Struct({
    value: Schema.NullOr(Schema.String),
    today: Schema.String,
    label: Schema.String,
    placeholder: Schema.optional(Schema.String),
    class: Schema.optional(Schema.String),
  }),
  model: Schema.Struct({ open: Schema.Boolean, month: Schema.NullOr(Schema.DateTimeUtc) }),
  message: DatePickerMessage,
  events: DatePickerEvents,
  restore: false,
}).make({
  init: () => ({ open: false, month: null }),
  update: {
    PickedDate: ($, { date }) =>
      $.evolve({ open: false }).emit(
        DatePickerEvents.Picked({ day: date === null ? null : dayOf(date) }),
      ),
    RequestedOpen: ($) => $.evolve({ open: true, month: null }),
    RequestedClose: ($) => $.evolve({ open: false }),
    RequestedMonth: ($, { month }) => $.evolve({ month }),
  },
  view: (h, model) => {
    const { label, placeholder, today, value } = h.props;

    return KitDatePicker(h, {
      props: {
        locale: "en-US",
        open: model.open,
        month: model.month ?? midnight(`${(value ?? today).slice(0, 7)}-01`),
        today: midnight(today),
        value: value === null ? null : midnight(value),
      },
      onEmit: {
        Picked: ({ date }) => DatePickerMessage.PickedDate({ date }),
        RequestedOpen: () => DatePickerMessage.RequestedOpen(),
        RequestedClose: () => DatePickerMessage.RequestedClose(),
        RequestedMonth: ({ month }) => DatePickerMessage.RequestedMonth({ month }),
      },
      view: (picker) =>
        h.div.class(cn("relative w-full", h.props.class)).children(
          Input(
            h,
            picker
              .input(h.input.class(cn(inputClass(), "pe-8")))
              .attrs({ "aria-label": label, placeholder }),
          ),
          picker
            .trigger(
              Button(h, {
                variant: "ghost",
                size: "icon-xs",
                class: "absolute end-1 top-1/2 -translate-y-1/2",
              }),
            )
            .attr("aria-label", `Choose ${label.toLowerCase()}`)
            .children(Icon(h, Calendar)),
          picker.positioner(h.div.class(layerClass())).children(
            picker
              .popup(h.div.class(cn(PANEL, FADE, "rounded-xl p-2 [--cell-size:--spacing(9)]")))
              .attrs({ "aria-label": label, "data-slot": "calendar" })
              .children(
                picker.root(h.div.class("relative")).children(
                  h.div
                    .class("absolute top-0 z-1 flex w-full justify-between")
                    .children(
                      picker
                        .previous(Button(h, { variant: "ghost", size: "icon" }))
                        .children(Icon(h, ChevronLeft)),
                      picker
                        .next(Button(h, { variant: "ghost", size: "icon" }))
                        .children(Icon(h, ChevronRight)),
                    ),
                  ...picker.months.map((month) =>
                    h.section.key(month.title).children(
                      month
                        .heading(
                          h.h3.class(
                            "mb-1 flex h-(--cell-size) items-center justify-center font-medium text-sm",
                          ),
                        )
                        .children(month.title),
                      month.grid(h.table).children(
                        h.thead(
                          h.tr(
                            ...picker.weekdays.map((weekday, index) =>
                              picker
                                .weekday({
                                  element: h.th
                                    .key(weekday.long)
                                    .class(
                                      "size-(--cell-size) p-0 font-medium text-muted-foreground/72 text-xs",
                                    ),
                                  index,
                                })
                                .children(weekday.short.slice(0, 2)),
                            ),
                          ),
                        ),
                        h.tbody(
                          ...month.weeks.map((week) =>
                            h.tr.key(dayOf(week[0] ?? START)).children(
                              ...week.map((date) =>
                                month
                                  .cell({
                                    date,
                                    element: h.td.class("size-(--cell-size) p-0 py-px text-sm"),
                                  })
                                  .children(
                                    month
                                      .day({
                                        date,
                                        element: h.button.class(
                                          cn(DAY_BUTTON, dayOf(date) === today && TODAY),
                                        ),
                                      })
                                      .children(String(DateTime.getPartUtc(date, "day"))),
                                  ),
                              ),
                            ),
                          ),
                        ),
                      ),
                    ),
                  ),
                ),
              ),
          ),
        ),
    });
  },
});
