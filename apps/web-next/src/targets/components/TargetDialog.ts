import { CategoryGroup } from "@reeve/contract";
import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { inBook } from "#api/book-data";
import { OpenBook } from "#books/components/OpenBook";
import { ListSchedules } from "#schedules/queries/ListSchedules";
import { GetCategoryTargets } from "../queries/GetCategoryTargets.ts";
import { TargetRequestSchema } from "../request.ts";
import { TargetEditor } from "./TargetEditor.ts";

const TargetDialogMessage = UiSchema.TaggedEnum({ Closed: {} });

export const TargetDialogEvents = UiSchema.TaggedEnum({ Closed: {} });

export const TargetDialog = Html.component({
  name: "TargetDialog",
  props: Schema.Struct({
    open: Schema.Boolean,
    request: TargetRequestSchema,
    groups: Schema.Array(CategoryGroup),
  }),
  model: Schema.Null,
  message: TargetDialogMessage,
  events: TargetDialogEvents,
  reads: { book: OpenBook },
  queries: {
    saved: {
      query: GetCategoryTargets,
      args: ({ props, reads }) => ({
        params: { book: reads.book.id, category: props.request.category.id },
      }),
    },
    schedules: { query: ListSchedules, args: ({ reads }) => inBook(reads.book, {}) },
  },
}).make({
  init: () => null,
  update: ($) => $.emit(TargetDialogEvents.Closed()),
  view: (h) =>
    TargetEditor(h, {
      props: {
        ...h.props,
        saved: AsyncResult.getOrElse(h.queries.saved, () => null),
        schedules: AsyncResult.getOrElse(h.queries.schedules, () => null),
      },
      onEmit: { Closed: () => TargetDialogMessage.Closed() },
    }),
});
