import { CategoryGroup } from "@reeve/contract";
import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { cn } from "@reeve/ui-next/cn";
import { StickyNote } from "@reeve/ui-next/icons";
import { NotesButton } from "#notes/components/NotesButton";
import { BudgetAskSchema, BudgetAskEvents } from "../ask.ts";
import { groupActions } from "../card-actions.ts";
import type { CardAction } from "../card-actions.ts";
import { Card } from "./cards.ts";

const GroupCardMessage = UiSchema.TaggedEnum({
  Asked: { ask: BudgetAskSchema },
  ClickedNote: {},
  ClosedNote: {},
});

const asked = ({ ask, ...item }: CardAction) => ({
  ...item,
  onClick: GroupCardMessage.Asked({ ask }),
});

export const GroupCard = Html.component({
  name: "GroupCard",
  props: Schema.Struct({
    group: CategoryGroup,
    months: Schema.Array(Schema.String),
    named: Schema.optional(Schema.Boolean),
  }),
  model: Schema.Struct({ noteOpen: Schema.Boolean }),
  message: GroupCardMessage,
  events: BudgetAskEvents,
  restore: false,
}).make({
  init: () => ({ noteOpen: false }),
  update: {
    Asked: ($, { ask }) => $.emit(BudgetAskEvents.Asked({ ask })),
    ClickedNote: ($) => $.evolve({ noteOpen: true }),
    ClosedNote: ($) => $.evolve({ noteOpen: false }),
  },
  view: (h, { noteOpen }) => {
    const { group, months, named } = h.props;
    const { afterNote, beforeNote } = groupActions(group, months);
    const hasNote = group.notes !== null && group.notes !== "";

    const nameTrigger = h.button
      .class(
        cn(
          "line-clamp-2 min-h-8 min-w-0 flex-1 cursor-pointer text-left text-sm font-medium break-words outline-none focus-visible:underline",
          group.hidden && "opacity-60",
        ),
      )
      .attr("type", "button")
      .children(group.name);

    return h.div.class("contents").children(
      NotesButton(h, {
        props: { id: group.id, note: group.notes, onlyMark: true, opened: noteOpen },
        onEmit: { Closed: () => GroupCardMessage.ClosedNote() },
      }),
      Card(h, {
        key: "card",
        name: group.name,
        description: group.description,
        rulesOf: group,
        trigger: named === true ? nameTrigger : undefined,
        items: [
          ...beforeNote.map(asked),
          {
            label: hasNote ? "Edit note…" : "Add note…",
            icon: StickyNote,
            onClick: GroupCardMessage.ClickedNote(),
          },
          ...afterNote.map(asked),
        ],
      }),
    );
  },
});
