import { today } from "@reeve/contract/rules";
import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Html } from "effect/ui/html";
import { OpenBook } from "#books/components/OpenBook";
import { money } from "#books/format";
import { PaneFrame } from "#pane/components/PaneFrame";
import { QueryBody } from "#shell/components/Page";
import { openedFields } from "../form.ts";
import { GetSchedule } from "../queries/GetSchedule.ts";
import { ScheduleEditor } from "./ScheduleEditor.ts";

export const ScheduleRecord = Html.component({
  name: "ScheduleRecord",
  props: Schema.Struct({ schedule: Schema.String }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { book: OpenBook },
  queries: {
    schedule: {
      query: GetSchedule,
      args: ({ props, reads }) => ({
        params: { book: reads.book.id, id: props.schedule },
        query: {},
      }),
    },
  },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const { schedule } = h.queries;

    if (!AsyncResult.isSuccess(schedule)) {
      return PaneFrame(h, {
        props: { title: "Edit schedule" },
        slots: { body: QueryBody(h, schedule, () => h.span) },
      });
    }

    return ScheduleEditor(h, {
      props: {
        schedule: schedule.value.id,
        opened: openedFields({
          schedule: schedule.value,
          draft: {},
          today: today(),
          format: (amount) => money(h.reads.book, amount),
        }),
      },
    });
  },
});
