import { RegisterRow } from "@reeve/contract";
import { Effect, Schema, Stream } from "effect";
import { Subscription, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Host } from "#host/services/Host";

const IdsSchema = Schema.Array(Schema.String);

const HostMarksMessage = UiSchema.TaggedEnum({
  AskedMarks: { ids: IdsSchema },
  ChangedRows: {},
});

export const HostMarksEvents = UiSchema.TaggedEnum({
  Marked: { rows: Schema.Array(RegisterRow) },
});

const HostMarksDefinition = Html.component({
  name: "HostMarks",
  props: Schema.Struct({ rows: Schema.Array(RegisterRow) }),
  model: Schema.Struct({ waiting: Schema.NullOr(IdsSchema) }),
  message: HostMarksMessage,
  events: HostMarksEvents,
});

const marks = HostMarksDefinition.update(($) => $.model);

const mark = ($: Parameters<typeof marks>[0], ids: readonly string[]) => {
  const rows = $.props.rows.filter(({ transactionId }) => ids.includes(transactionId));
  return rows.length === 0 && ids.length > 0
    ? $.evolve({ waiting: ids })
    : $.evolve({ waiting: null }).emit(HostMarksEvents.Marked({ rows }));
};

export const HostMarks = HostMarksDefinition.make({
  init: () => ({ waiting: null }),
  onPropsChange: (props, previous) =>
    props.rows === previous.rows ? undefined : HostMarksMessage.ChangedRows(),
  update: ($, message) =>
    HostMarksMessage.match(message, {
      AskedMarks: ({ ids }) => mark($, ids),
      ChangedRows: () => ($.model.waiting === null ? $.model : mark($, $.model.waiting)),
    }),
  subscriptions: () => [
    Subscription.make("host-marks", [], () =>
      Stream.unwrap(
        Effect.gen(function* followMarks() {
          const host = yield* Host;
          return host.marks.pipe(Stream.map(({ ids }) => HostMarksMessage.AskedMarks({ ids })));
        }),
      ),
    ),
  ],
  view: (h) => h.div.attr("hidden", ""),
});
