import { Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { Icon } from "@reeve/ui-next/icon";
import { Plus } from "@reeve/ui-next/icons";
import { TextInput } from "@reeve/ui-next/input";
import { describeFailure, FailureSchema } from "#api/failure";
import { OpenBook } from "#books/components/OpenBook";
import { money } from "#books/format";
import { notifyFailure } from "#toasts/services/Notify";
import { EMPTY_LINE, NewLineSchema, readLine } from "../new-line.ts";
import type { NewLine } from "../new-line.ts";
import { AddLines } from "../services/AddLines.ts";

const NewLineFormMessage = UiSchema.TaggedEnum({
  UpdatedLine: { line: NewLineSchema },
  Submitted: {},
  SucceededAdd: {},
  FailedAdd: FailureSchema.fields,
});

const FIGURE =
  "shrink-0 max-md:w-auto max-md:min-w-0 max-md:flex-1 max-md:basis-16 [&_input]:text-right";

export const NewLineForm = Html.component({
  name: "NewLineForm",
  props: Schema.Struct({ receipt: Schema.String }),
  model: NewLineSchema,
  message: NewLineFormMessage,
  reads: { book: OpenBook },
}).make({
  init: () => EMPTY_LINE,
  update: {
    UpdatedLine: ($, { line }) => $.set(line),
    Submitted: ($) => {
      const { line } = readLine($.reads.book, $.model);

      return line === null
        ? $.model
        : $.run(
            AddLines.make({
              params: { book: $.reads.book.id, receipt: $.props.receipt },
              payload: { lines: [line] },
            }).pipe(
              Command.match({
                onSuccess: () => NewLineFormMessage.SucceededAdd(),
                onFailure: (problem) => NewLineFormMessage.FailedAdd(describeFailure(problem)),
              }),
            ),
          );
    },
    SucceededAdd: ($) => $.set(EMPTY_LINE),
    FailedAdd: ($, problem) => $.run(notifyFailure(problem)),
  },
  view: (h, model) => {
    const { book } = h.reads;
    const { computed, line } = readLine(book, model);

    const updated = (field: keyof NewLine) => (text: string) =>
      NewLineFormMessage.UpdatedLine({ line: { ...model, [field]: text } });

    return h.form
      .class("flex items-center gap-1 bg-muted/20 px-1.5 py-1.5 max-md:flex-wrap")
      .on("submit", NewLineFormMessage.Submitted())
      .children(
        Icon(h, Plus, "mx-1 size-4 shrink-0 text-muted-foreground"),
        TextInput(h, {
          label: "New line text",
          placeholder: "Add a line…",
          class: "min-w-0 flex-1 max-md:basis-[calc(100%-2.5rem)]",
          value: model.text,
          onUpdate: updated("text"),
        }),
        TextInput(h, {
          label: "New line quantity",
          inputMode: "decimal",
          class: `${FIGURE} w-16`,
          value: model.quantity,
          onUpdate: updated("quantity"),
        }),
        TextInput(h, {
          label: "New line unit price",
          inputMode: "decimal",
          placeholder: "Price",
          class: `${FIGURE} w-22`,
          value: model.price,
          onUpdate: updated("price"),
        }),
        TextInput(h, {
          label: "New line total",
          inputMode: "decimal",
          placeholder: computed === null ? "Total" : money(book, computed),
          class: `${FIGURE} w-24`,
          value: model.total,
          onUpdate: updated("total"),
        }),
        Button(h, {
          type: "submit",
          variant: "outline",
          disabled: line === null,
          loading: h.isRunning(AddLines),
        }).children("Add"),
      );
  },
});
