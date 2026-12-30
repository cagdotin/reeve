import type { Book } from "@reeve/contract";
import { CategoryGroup } from "@reeve/contract";
import { Match, Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { Dialog } from "@reeve/ui-next/dialog";
import { LabeledField } from "@reeve/ui-next/field";
import { TextInput } from "@reeve/ui-next/input";
import { ChoiceSelect } from "@reeve/ui-next/select";
import { TextArea } from "@reeve/ui-next/textarea";
import { writeTo } from "#api/book-data";
import { describeFailure, FailureSchema } from "#api/failure";
import { OpenBook } from "#books/components/OpenBook";
import { notifyFailure } from "#toasts/services/Notify";
import { choosesGroup, draftFor, planCategory, transferTargets, wordsFor } from "../dialog-plan.ts";
import type { CategoryPlan } from "../dialog-plan.ts";
import { CategoryRequestSchema } from "../request.ts";
import { CreateCategory } from "../services/CreateCategory.ts";
import { CreateCategoryGroup } from "../services/CreateCategoryGroup.ts";
import { DeleteCategory } from "../services/DeleteCategory.ts";
import { DeleteCategoryGroup } from "../services/DeleteCategoryGroup.ts";
import { UpdateCategory } from "../services/UpdateCategory.ts";
import { UpdateCategoryGroup } from "../services/UpdateCategoryGroup.ts";
import { CategorySelect } from "./CategorySelect.ts";

const CategoryDialogMessage = UiSchema.TaggedEnum({
  UpdatedName: { name: Schema.String },
  UpdatedDescription: { description: Schema.String },
  PickedGroup: { group: Schema.String },
  PickedTransfer: { category: Schema.NullOr(Schema.String) },
  SubmittedForm: {},
  Closed: {},
  FailedWrite: FailureSchema.fields,
});

export const CategoryDialogEvents = UiSchema.TaggedEnum({ Closed: {} });

const outcome = {
  onSuccess: () => CategoryDialogMessage.Closed(),
  onFailure: (problem: { readonly message: string }) =>
    CategoryDialogMessage.FailedWrite(describeFailure(problem)),
};

const commandFor = (book: Pick<Book, "id">, plan: CategoryPlan) => {
  const at = (id: string) => ({ params: { book: book.id, id } });

  return Match.value(plan).pipe(
    Match.discriminatorsExhaustive("kind")({
      incomplete: () => null,
      "create-group": ({ description, name }) =>
        CreateCategoryGroup.make(writeTo(book, { name, description })).pipe(Command.match(outcome)),
      "create-category": ({ description, name, place }) =>
        CreateCategory.make(writeTo(book, { name, description, ...place, before: null })).pipe(
          Command.match(outcome),
        ),
      "update-group": ({ description, id, name }) =>
        UpdateCategoryGroup.make({ ...at(id), payload: { name, description } }).pipe(
          Command.match(outcome),
        ),
      "update-category": ({ description, id, name }) =>
        UpdateCategory.make({ ...at(id), payload: { name, description } }).pipe(
          Command.match(outcome),
        ),
      "delete-group": ({ id, payload }) =>
        DeleteCategoryGroup.make({ ...at(id), payload }).pipe(Command.match(outcome)),
      "delete-category": ({ id, payload }) =>
        DeleteCategory.make({ ...at(id), payload }).pipe(Command.match(outcome)),
    }),
  );
};

export const CategoryDialog = Html.component({
  name: "CategoryDialog",
  props: Schema.Struct({
    open: Schema.Boolean,
    request: CategoryRequestSchema,
    groups: Schema.Array(CategoryGroup),
  }),
  model: Schema.Struct({
    name: Schema.String,
    description: Schema.String,
    groupId: Schema.NullOr(Schema.String),
    transfer: Schema.NullOr(Schema.String),
  }),
  message: CategoryDialogMessage,
  events: CategoryDialogEvents,
  reads: { book: OpenBook },
  restore: false,
}).make({
  init: ($) => draftFor($.props.request, $.props.groups),
  update: {
    UpdatedName: ($, { name }) => $.evolve({ name }),
    UpdatedDescription: ($, { description }) => $.evolve({ description }),
    PickedGroup: ($, { group }) => $.evolve({ groupId: group }),
    PickedTransfer: ($, { category }) => $.evolve({ transfer: category }),
    SubmittedForm: ($) => {
      const command = commandFor($.reads.book, planCategory($.props.request, $.model));

      return command === null ? $.model : $.run(command);
    },
    Closed: ($) => $.emit(CategoryDialogEvents.Closed()),
    FailedWrite: ($, problem) => $.run(notifyFailure(problem)),
  },
  view: (h, model) => {
    const { groups, request } = h.props;
    const { description, submit: action, title } = wordsFor(request);
    const deleting = action === "Delete";

    const transferField = LabeledField(h, "Move to", () =>
      CategorySelect(h, {
        ...transferTargets(request, groups),
        label: "Move to",
        autofocus: true,
        placeholder: "Nothing to move",
        value: model.transfer,
        onPick: (category) => CategoryDialogMessage.PickedTransfer({ category }),
      }),
    );

    const nameField = LabeledField(h, "Name", (id) =>
      TextInput(h, {
        id,
        autofocus: true,
        value: model.name,
        onUpdate: (name) => CategoryDialogMessage.UpdatedName({ name }),
      }),
    );

    return Dialog(h, {
      key: "category",
      open: h.props.open,
      class: "max-w-sm",
      panelClass: "grid gap-4",
      title,
      description,
      onClose: CategoryDialogMessage.Closed(),
      onSubmit: CategoryDialogMessage.SubmittedForm(),
      children: [
        deleting ? transferField : nameField,
        choosesGroup(request)
          ? LabeledField(h, "Group", () =>
              ChoiceSelect(h, {
                key: "group",
                props: {
                  label: "Group",
                  items: groups.map((group) => ({ value: group.id, label: group.name })),
                  value: model.groupId,
                },
                onEmit: {
                  Picked: ({ value }) => CategoryDialogMessage.PickedGroup({ group: value }),
                },
              }),
            )
          : null,
        deleting
          ? null
          : LabeledField(h, "Description", () =>
              TextArea(h, {
                label: "Description",
                placeholder: "What belongs here, for you and your agents",
                value: model.description,
                onUpdate: (next) => CategoryDialogMessage.UpdatedDescription({ description: next }),
              }),
            ),
      ],
      footer: [
        Button(h, { variant: "ghost" })
          .on("click", CategoryDialogMessage.Closed())
          .children("Cancel"),
        Button(h, {
          type: "submit",
          variant: deleting ? "destructive" : "default",
          disabled: !deleting && model.name.trim() === "",
        }).children(action),
      ],
    });
  },
});
