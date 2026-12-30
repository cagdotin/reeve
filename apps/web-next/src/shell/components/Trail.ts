import { UiSchema } from "effect/ui";
import { Schema } from "effect";
import { Html } from "effect/ui/html";
import { startingTrail, TrailSchema, visited, VisitSchema } from "../trail.ts";

export const TrailMessage = UiSchema.TaggedEnum({ Visited: { visit: VisitSchema } });

export const Trail = Html.component({
  name: "Trail",
  props: Schema.Struct({ start: VisitSchema }),
  model: TrailSchema,
  message: TrailMessage,
  shares: { value: ({ model }) => model, receives: ["Visited"] },
}).make({
  init: ($) => startingTrail($.props.start),
  update: { Visited: ($, { visit }) => visited($.model, visit) },
});
