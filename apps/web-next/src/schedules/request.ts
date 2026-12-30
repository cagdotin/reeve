import { ScheduleActivity } from "@reeve/contract/catalog";
import { UiSchema } from "effect/ui";
import { definePane } from "#pane/components/Pane";
import { ScheduleDraftSchema } from "./form.ts";

export const ScheduleRequestSchema = UiSchema.TaggedEnum({
  Creating: { draft: ScheduleDraftSchema },
  Editing: { schedule: ScheduleActivity },
  Deleting: { schedule: ScheduleActivity },
});

export type ScheduleRequest = typeof ScheduleRequestSchema.Type;

export const schedulePane = definePane(ScheduleRequestSchema);
