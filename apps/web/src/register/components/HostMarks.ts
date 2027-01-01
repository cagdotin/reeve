import { RegisterRow } from "@reeve/contract";
import { Effect, Schema, Stream } from "effect";
import { Subscription, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Host } from "#host/services/Host";

const IdsSchema = Schema.Array(Schema.String);

const HostMarksMessage = UiSchema.TaggedEnum({
  AskedMarks: { ids: IdsSchema },
  AskedForm: { form: Schema.NullOr(Schema.String) },
  ChangedRows: {},
});

export const HostMarksEvents = UiSchema.TaggedEnum({
  Marked: { rows: Schema.Array(RegisterRow) },
  RequestedForm: { row: Schema.NullOr(RegisterRow) },
});

const HostMarksDefinition = Html.component({
  name: "HostMarks",
  props: Schema.Struct({ rows: Schema.Array(RegisterRow) }),
  model: Schema.Struct({
    waiting: Schema.NullOr(IdsSchema),
    form: Schema.NullOr(Schema.String),
  }),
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

const NEW = "new";

const openForm = ($: Parameters<typeof marks>[0], form: string | null) => {
  const row = $.props.rows.find(({ transactionId }) => transactionId === form) ?? null;
  return form === null || (row === null && form !== NEW)
    ? $.evolve({ form })
    : $.evolve({ form: null }).emit(HostMarksEvents.RequestedForm({ row }));
};

export const HostMarks = HostMarksDefinition.make({
  init: () => ({ waiting: null, form: null }),
  onPropsChange: (props, previous) =>
    props.rows === previous.rows ? undefined : HostMarksMessage.ChangedRows(),
  update: ($, message) =>
    HostMarksMessage.match(message, {
      AskedMarks: ({ ids }) => mark($, ids),
      AskedForm: ({ form }) => openForm($, form),
      ChangedRows: () => {
        const { form, waiting } = $.model;
        if (form !== null) {
          return openForm($, form);
        }
        return waiting === null ? $.model : mark($, waiting);
      },
    }),
  subscriptions: () => [
    Subscription.make("host-marks", [], () =>
      Stream.unwrap(
        Effect.gen(function* followMarks() {
          const host = yield* Host;
          return Stream.merge(
            host.marks.pipe(Stream.map(({ ids }) => HostMarksMessage.AskedMarks({ ids }))),
            host.forms.pipe(Stream.map((form) => HostMarksMessage.AskedForm({ form }))),
          );
        }),
      ),
    ),
  ],
  view: (h) => h.div.attr("hidden", ""),
});
