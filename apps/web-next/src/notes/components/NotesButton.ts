import { Schema } from "effect";
import { Command, Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { cn } from "@reeve/ui-next/cn";
import { Icon } from "@reeve/ui-next/icon";
import { StickyNote } from "@reeve/ui-next/icons";
import { ControlledPopover } from "@reeve/ui-next/popover";
import { TextArea } from "@reeve/ui-next/textarea";
import { describeFailure, FailureSchema } from "#api/failure";
import { OpenBook } from "#books/components/OpenBook";
import { notifyFailure } from "#toasts/services/Notify";
import { SetNote } from "../services/SetNote.ts";

const NotesButtonMessage = UiSchema.TaggedEnum({
  OpenedNote: {},
  ClosedNote: {},
  UpdatedNote: { note: Schema.String },
  FailedSave: FailureSchema.fields,
});

export const NotesButtonEvents = UiSchema.TaggedEnum({ Closed: {} });

export const NotesButton = Html.component({
  name: "NotesButton",
  props: Schema.Struct({
    id: Schema.String,
    note: Schema.NullOr(Schema.String),
    onlyMark: Schema.optional(Schema.Boolean),
    opened: Schema.optional(Schema.Boolean),
    class: Schema.optional(Schema.String),
  }),
  model: Schema.Struct({ open: Schema.Boolean, draft: Schema.NullOr(Schema.String) }),
  message: NotesButtonMessage,
  events: NotesButtonEvents,
  reads: { book: OpenBook },
  restore: false,
}).make({
  init: () => ({ open: false, draft: null }),
  update: {
    OpenedNote: ($) => $.evolve({ open: true }),
    ClosedNote: ($) => {
      const { draft } = $.model;
      const { id, note } = $.props;
      const closed = $.set({ open: false, draft: null }).emit(NotesButtonEvents.Closed());

      return draft === null || draft === (note ?? "")
        ? closed
        : closed.run(
            SetNote.make({
              params: { book: $.reads.book.id, id },
              payload: { note: draft },
            }).pipe(
              Command.match({
                onSuccess: () => Component.noop,
                onFailure: (problem) => NotesButtonMessage.FailedSave(describeFailure(problem)),
              }),
            ),
          );
    },
    UpdatedNote: ($, { note }) => $.evolve({ draft: note }),
    FailedSave: ($, problem) => $.run(notifyFailure(problem)),
  },
  view: (h, model) => {
    const { class: className, note, onlyMark, opened } = h.props;
    const open = model.open || opened === true;
    const hasNote = note !== null && note !== "";
    const look = { "aria-label": hasNote ? "Edit note" : "Add note", title: note ?? undefined };

    if (onlyMark === true && !hasNote && !open) {
      return h.span.attr("hidden", "");
    }

    return ControlledPopover(h, {
      key: "note",
      align: "start",
      class: "w-72",
      open,
      onOpen: NotesButtonMessage.OpenedNote(),
      onClose: NotesButtonMessage.ClosedNote(),
      trigger: (trigger) =>
        trigger({
          element:
            onlyMark === true
              ? h.button
                  .class(
                    cn(
                      "flex size-5 shrink-0 cursor-pointer items-center justify-center rounded text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring",
                      className,
                    ),
                  )
                  .attrs({ type: "button", ...look })
                  .children(Icon(h, StickyNote, cn("size-3", hasNote && "fill-current/20")))
              : Button(h, {
                  size: "icon-xs",
                  variant: "ghost",
                  class: cn(
                    "shrink-0 text-muted-foreground",
                    !hasNote &&
                      "opacity-0 group-hover/row:opacity-100 focus-visible:opacity-100 data-popup-open:opacity-100",
                    className,
                  ),
                })
                  .attrs(look)
                  .children(Icon(h, StickyNote, hasNote ? "fill-current/20" : undefined)),
        }),
      children: () => [
        h.div.class("w-full p-4").children(
          TextArea(h, {
            label: "Notes",
            placeholder: "Notes",
            autofocus: true,
            rows: 4,
            value: model.draft ?? note ?? "",
            onUpdate: (next) => NotesButtonMessage.UpdatedNote({ note: next }),
          }),
        ),
      ],
    });
  },
});
