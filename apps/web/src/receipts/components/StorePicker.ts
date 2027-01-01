import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Picker } from "@reeve/ui/picker";
import { ofBook } from "#api/book-data";
import { ListPayees } from "#api/operations";
import { OpenBook } from "#books/components/OpenBook";

const StorePickerMessage = UiSchema.TaggedEnum({ UpdatedStore: { text: Schema.String } });

export const StorePickerEvents = UiSchema.TaggedEnum({
  Updated: { text: Schema.String, payeeId: Schema.NullOr(Schema.String) },
});

export const StorePicker = Html.component({
  name: "StorePicker",
  props: Schema.Struct({ value: Schema.String, autofocus: Schema.optional(Schema.Boolean) }),
  model: Schema.Null,
  message: StorePickerMessage,
  events: StorePickerEvents,
  reads: { book: OpenBook },
  queries: {
    payees: { query: ListPayees, args: ofBook },
  },
}).make({
  init: () => null,
  update: ($, { text }) => {
    const payees = AsyncResult.getOrElse($.queries.payees, () => []);
    const payeeId = payees.find(({ name }) => name === text)?.id ?? null;
    return $.emit(StorePickerEvents.Updated({ text, payeeId }));
  },
  view: (h) =>
    Picker(h, {
      props: {
        ...h.props,
        label: "Store",
        placeholder: "Store",
        class: "w-full",
        items: AsyncResult.getOrElse(h.queries.payees, () => [])
          .toSorted((a, b) => Number(b.favorite) - Number(a.favorite))
          .map(({ id, name }) => ({ value: id, label: name })),
      },
      onEmit: { Updated: ({ value }) => StorePickerMessage.UpdatedStore({ text: value }) },
    }),
});
