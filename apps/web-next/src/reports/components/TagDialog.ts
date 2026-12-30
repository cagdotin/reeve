import { Tag } from "@reeve/contract/catalog";
import { Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { cn } from "@reeve/ui-next/cn";
import { Dialog } from "@reeve/ui-next/dialog";
import { TextInput } from "@reeve/ui-next/input";
import { Switch } from "@reeve/ui-next/switch";
import { writeTo } from "#api/book-data";
import { describeFailure, FailureSchema } from "#api/failure";
import { OpenBook } from "#books/components/OpenBook";
import { notifyFailure } from "#toasts/services/Notify";
import { CreateTag } from "../services/CreateTag.ts";
import { UpdateTag } from "../services/UpdateTag.ts";
import { newTag, NO_COLOR, SWATCHES, tagChange, tagDraftOf, tagName } from "../tags.ts";

const TagDialogMessage = UiSchema.TaggedEnum({
  Opened: { tag: Schema.NullOr(Tag) },
  UpdatedName: { name: Schema.String },
  PickedColor: { color: Schema.NullOr(Schema.String) },
  UpdatedDescription: { description: Schema.String },
  ToggledHidden: { hidden: Schema.Boolean },
  Submitted: {},
  Closed: {},
  SucceededSave: {},
  FailedSave: FailureSchema.fields,
});

export const TagDialogEvents = UiSchema.TaggedEnum({ Closed: {} });

export const TagChip = <M>(
  h: Html.H<M>,
  { color, name }: { readonly color: string | null; readonly name: string },
) =>
  h.span
    .class("inline-flex items-center gap-1.5 rounded-md border px-1.5 py-0.5 text-xs font-medium")
    .children(
      h.span
        .class("size-2 rounded-full")
        .attr("aria-hidden", "true")
        .style({ backgroundColor: color ?? "var(--muted-foreground)" }),
      `#${name}`,
    );

const saved = {
  onSuccess: () => TagDialogMessage.SucceededSave(),
  onFailure: (problem: { readonly message: string }) =>
    TagDialogMessage.FailedSave(describeFailure(problem)),
};

export const TagDialog = Html.component({
  name: "TagDialog",
  props: Schema.Struct({ open: Schema.Boolean, tag: Schema.NullOr(Tag) }),
  model: Schema.Struct({
    name: Schema.String,
    color: Schema.NullOr(Schema.String),
    description: Schema.String,
    hidden: Schema.Boolean,
  }),
  message: TagDialogMessage,
  events: TagDialogEvents,
  reads: { book: OpenBook },
}).make({
  init: ($) => tagDraftOf($.props.tag),
  onPropsChange: ({ open, tag }, previous) =>
    open && !previous.open ? TagDialogMessage.Opened({ tag }) : undefined,
  update: {
    Opened: ($, { tag }) => $.set(tagDraftOf(tag)),
    UpdatedName: ($, { name }) => $.evolve({ name }),
    PickedColor: ($, { color }) => $.evolve({ color }),
    UpdatedDescription: ($, { description }) => $.evolve({ description }),
    ToggledHidden: ($, { hidden }) => $.evolve({ hidden }),
    Submitted: ($) => {
      const { tag } = $.props;
      const { book } = $.reads;

      if (tagName($.model.name) === "") {
        return $.model;
      }

      return $.run(
        tag === null
          ? CreateTag.make(writeTo(book, newTag($.model))).pipe(Command.match(saved))
          : UpdateTag.make({
              params: { book: book.id, id: tag.id },
              payload: tagChange(tag, $.model),
            }).pipe(Command.match(saved)),
      );
    },
    Closed: ($) => $.emit(TagDialogEvents.Closed()),
    SucceededSave: ($) => $.emit(TagDialogEvents.Closed()),
    FailedSave: ($, problem) => $.run(notifyFailure(problem)),
  },
  view: (h, draft) => {
    const { open, tag } = h.props;
    const name = tagName(draft.name);

    return Dialog(h, {
      key: "tag",
      open,
      title: tag === null ? "New tag" : "Edit tag",
      class: "max-w-md",
      panelClass: "grid gap-4",
      onClose: TagDialogMessage.Closed(),
      onSubmit: TagDialogMessage.Submitted(),
      children: [
        h.label.class("grid gap-1.5 text-sm").children(
          "Name",
          TextInput(h, {
            label: "Name",
            autofocus: true,
            value: draft.name,
            onUpdate: (text) => TagDialogMessage.UpdatedName({ name: text }),
          }),
          tag !== null && name !== tag.tag && name !== ""
            ? h.span
                .class("text-xs text-muted-foreground")
                .children(`Notes that use #${tag.tag} will say #${name}.`)
            : null,
        ),
        h.div.class("grid gap-1.5 text-sm").children(
          "Color",
          h.div.class("flex flex-wrap items-center gap-1.5").children(
            SWATCHES.map((swatch) =>
              h.button
                .key(swatch)
                .class(
                  cn(
                    "size-6 cursor-pointer rounded-full ring-offset-2 ring-offset-background",
                    draft.color === swatch && "ring-2 ring-ring",
                  ),
                )
                .attrs({
                  type: "button",
                  "aria-label": `Color ${swatch}`,
                  "aria-pressed": draft.color === swatch ? "true" : "false",
                })
                .style({ backgroundColor: swatch })
                .on("click", TagDialogMessage.PickedColor({ color: swatch })),
            ),
            h.input
              .class("size-6 cursor-pointer rounded-full border-0 bg-transparent p-0")
              .attrs({ type: "color", "aria-label": "Custom color" })
              .value(draft.color ?? NO_COLOR)
              .on("input", ({ value }) => TagDialogMessage.PickedColor({ color: value })),
            Button(h, { variant: "ghost" })
              .on("click", TagDialogMessage.PickedColor({ color: null }))
              .children("No color"),
          ),
        ),
        h.div.class("grid gap-1.5 text-sm").children(
          "Description",
          TextInput(h, {
            label: "Description",
            value: draft.description,
            onUpdate: (description) => TagDialogMessage.UpdatedDescription({ description }),
          }),
        ),
        tag === null
          ? null
          : h.div.class("flex items-center gap-2 text-sm").children(
              Switch(h, {
                label: "Hide from tag pickers",
                checked: draft.hidden,
                onToggle: (hidden) => TagDialogMessage.ToggledHidden({ hidden }),
              }),
              "Hide from tag pickers",
            ),
        h.div
          .class("text-xs text-muted-foreground")
          .children(
            "Preview ",
            TagChip(h, { name: name === "" ? "tag" : name, color: draft.color }),
          ),
      ],
      footer: [
        Button(h, { variant: "ghost" }).on("click", TagDialogMessage.Closed()).children("Cancel"),
        Button(h, { type: "submit", disabled: name === "" }).children("Save"),
      ],
    });
  },
});
