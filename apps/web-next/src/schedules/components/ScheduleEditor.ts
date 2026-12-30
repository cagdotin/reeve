import { today } from "@reeve/contract/rules";
import { Option, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { Checkbox } from "@reeve/ui-next/checkbox";
import { Label } from "@reeve/ui-next/field";
import { TextInput } from "@reeve/ui-next/input";
import { ListAccounts } from "#accounts/queries/ListAccounts";
import { inBook, writeTo } from "#api/book-data";
import { describeFailure } from "#api/failure";
import { OpenBook } from "#books/components/OpenBook";
import { parseMoney } from "#books/format";
import { ListCategories } from "#categories/queries/ListCategories";
import { Pane, PaneMessage } from "#pane/components/Pane";
import { PaneFrame } from "#pane/components/PaneFrame";
import { PaneActions } from "#pane/form";
import { previewOf, refusalOf, saveBody, ScheduleFieldsSchema } from "../form.ts";
import type { ScheduleFields } from "../form.ts";
import { PreviewRecurrence } from "../queries/PreviewRecurrence.ts";
import { CreateSchedule } from "../services/CreateSchedule.ts";
import { UpdateSchedule } from "../services/UpdateSchedule.ts";
import { DatesPreview } from "./dates-preview.ts";
import {
  AccountLine,
  AmountLine,
  DateMatchLine,
  EndLine,
  PatternList,
  RepeatLine,
  WeekendLine,
} from "./form-lines.ts";

const ChangesSchema = ScheduleFieldsSchema.mapFields(Struct.map(Schema.optionalKey));

export const ScheduleEditorMessage = UiSchema.TaggedEnum({
  ChangedFields: { changes: ChangesSchema },
  SubmittedForm: {},
  RequestedSave: {},
  ClickedCancel: {},
  SucceededSave: {},
  FailedSave: { message: Schema.String },
});

const outcome = {
  onSuccess: () => ScheduleEditorMessage.SucceededSave(),
  onFailure: (problem: { readonly message: string }) =>
    ScheduleEditorMessage.FailedSave({ message: describeFailure(problem).message }),
};

const ScheduleEditorDefinition = Html.component({
  name: "ScheduleEditor",
  props: Schema.Struct({
    schedule: Schema.NullOr(Schema.String),
    opened: ScheduleFieldsSchema,
  }),
  model: Schema.Struct({ fields: ScheduleFieldsSchema }),
  message: ScheduleEditorMessage,
  reads: {
    book: OpenBook,
    pane: {
      provider: Pane,
      report: ({ fields }, { opened }) => ({
        dirty: JSON.stringify(fields) !== JSON.stringify(opened),
      }),
      onChange: ({ saveAsked }) => (saveAsked ? ScheduleEditorMessage.RequestedSave() : undefined),
    },
  },
  queries: {
    accounts: { query: ListAccounts, args: ({ reads }) => inBook(reads.book, {}) },
    categories: {
      query: ListCategories,
      args: ({ reads }) => ({ params: { book: reads.book.id } }),
    },
    preview: {
      query: PreviewRecurrence,
      args: ({ model, reads }) => {
        const recurring = previewOf(model.fields);

        return recurring === null ? undefined : writeTo(reads.book, recurring);
      },
    },
  },
});

const handles = ScheduleEditorDefinition.update(($) => $.model);

const save = ($: Parameters<typeof handles>[0]) => {
  const { book } = $.reads;
  const parse = (text: string) => parseMoney(book, text);
  const refusal = refusalOf($.model.fields, parse);
  const payload = saveBody($.model.fields, parse);

  if (refusal !== null || payload === null) {
    return $.send(
      Pane,
      PaneMessage.FailedSave({ message: refusal ?? "The amount is not a number." }),
    );
  }

  const { schedule } = $.props;

  return $.send(Pane, PaneMessage.StartedSave()).run(
    schedule === null
      ? CreateSchedule.make(writeTo(book, payload)).pipe(Command.match(outcome))
      : UpdateSchedule.make({ params: { book: book.id, id: schedule }, payload }).pipe(
          Command.match(outcome),
        ),
  );
};

export const ScheduleEditor = ScheduleEditorDefinition.make({
  init: ($) => ({ fields: $.props.opened }),
  update: ($, message) =>
    ScheduleEditorMessage.match(message, {
      ChangedFields: ({ changes }) => $.evolve({ fields: (fields) => ({ ...fields, ...changes }) }),
      SubmittedForm: () => save($),
      RequestedSave: () => save($),
      ClickedCancel: () => $.send(Pane, PaneMessage.CancelledEditor()),
      SucceededSave: () => $.send(Pane, PaneMessage.SucceededSave()),
      FailedSave: (problem) => $.send(Pane, PaneMessage.FailedSave(problem)),
    }),
  view: (h, { fields }) => {
    const { schedule } = h.props;
    const { book, pane } = h.reads;
    const formId = h.id("form");
    const parse = (text: string) => parseMoney(book, text);

    const line = {
      fields,
      parse,
      onChange: (changes: Partial<ScheduleFields>) =>
        ScheduleEditorMessage.ChangedFields({ changes }),
    };

    return PaneFrame(h, {
      props: { title: schedule === null ? "New schedule" : "Edit schedule" },
      slots: {
        body: h.form
          .id(formId)
          .class("grid gap-4")
          .on("submit", ScheduleEditorMessage.SubmittedForm())
          .children(
            h.div.class("grid gap-3").children(
              TextInput(h, {
                label: "Name",
                placeholder: "Name (optional)",
                value: fields.name,
                onUpdate: (name) => line.onChange({ name }),
              }),
              h.div.class("grid gap-2.5 rounded-lg border p-3").children(
                AmountLine(h, line),
                AccountLine(h, {
                  ...line,
                  accounts: AsyncResult.getOrElse(h.queries.accounts, () => []),
                  groups: AsyncResult.getOrElse(h.queries.categories, () => []),
                }),
                RepeatLine(h, line),
                fields.repeats && fields.frequency === "monthly" ? PatternList(h, line) : null,
                fields.repeats ? WeekendLine(h, line) : null,
                fields.repeats ? EndLine(h, line) : null,
                DateMatchLine(h, line),
              ),
              DatesPreview(h, {
                book,
                fields,
                today: today(),
                preview: Option.getOrNull(AsyncResult.value(h.queries.preview)),
              }),
              TextInput(h, {
                label: "Notes",
                placeholder: "Notes the transaction gets (optional)",
                value: fields.notes,
                onUpdate: (notes) => line.onChange({ notes }),
              }),
              Label(h, "flex items-center gap-2 font-normal").children(
                Checkbox(h, {
                  key: "posts",
                  checked: fields.posts,
                  onToggle: (posts) => line.onChange({ posts }),
                }),
                "Add the transaction automatically on its day",
              ),
            ),
          ),
        footer: PaneActions(h, {
          children: [
            Button(h, { variant: "ghost" })
              .on("click", ScheduleEditorMessage.ClickedCancel())
              .children("Cancel"),
            Button(h, {
              type: "submit",
              disabled: refusalOf(fields, parse) !== null,
              loading: pane.saving,
            })
              .attr("form", formId)
              .children(schedule === null ? "Create schedule" : "Save"),
          ],
        }),
      },
    });
  },
});
