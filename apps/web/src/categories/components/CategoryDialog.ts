import type { Book } from "@reeve/contract";
import { CategoryGroup } from "@reeve/contract";
import { Match, Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui/button";
import { Dialog } from "@reeve/ui/dialog";
import { LabeledField } from "@reeve/ui/field";
import { TextInput } from "@reeve/ui/input";
import { ChoiceSelect } from "@reeve/ui/select";
import { TextArea } from "@reeve/ui/textarea";
import { whenDone } from "#api/operation";
import { writeTo } from "#api/book-data";
import { OpenBook } from "#books/components/OpenBook";
import { choosesGroup, draftFor, planCategory, transferTargets, wordsFor } from "../dialog-plan.ts";
import type { CategoryPlan } from "../dialog-plan.ts";
import { CategoryRequestSchema } from "../request.ts";
import {
  CreateCategory,
  CreateCategoryGroup,
  DeleteCategory,
  DeleteCategoryGroup,
  UpdateCategory,
  UpdateCategoryGroup,
} from "#api/operations";
import { CategorySelect } from "./CategorySelect.ts";

const CategoryDialogMessage = UiSchema.TaggedEnum({
  UpdatedName: { name: Schema.String },
  UpdatedDescription: { description: Schema.String },
  PickedGroup: { group: Schema.String },
  PickedTransfer: { category: Schema.NullOr(Schema.String) },
  SubmittedForm: {},
  Closed: {},
});

export const CategoryDialogEvents = UiSchema.TaggedEnum({ Closed: {} });

const closed = Command.map(whenDone(() => CategoryDialogMessage.Closed()));

const commandFor = (book: Pick<Book, "id">, plan: CategoryPlan) => {
  const at = (id: string) => ({ params: { book: book.id, id } });
  return Match.value(plan).pipe(
    Match.discriminatorsExhaustive("kind")({
      incomplete: () => null,
      "create-group": ({ description, name }) =>
        CreateCategoryGroup.make(writeTo(book, { name, description })).pipe(closed),
      "create-category": ({ description, name, place }) =>
        CreateCategory.make(writeTo(book, { name, description, ...place, before: null })).pipe(
          closed,
        ),
      "update-group": ({ description, id, name }) =>
        UpdateCategoryGroup.make({ ...at(id), payload: { name, description } }).pipe(closed),
      "update-category": ({ description, id, name }) =>
        UpdateCategory.make({ ...at(id), payload: { name, description } }).pipe(closed),
      "delete-group": ({ id, payload }) =>
        DeleteCategoryGroup.make({ ...at(id), payload }).pipe(closed),
      "delete-category": ({ id, payload }) =>
        DeleteCategory.make({ ...at(id), payload }).pipe(closed),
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
