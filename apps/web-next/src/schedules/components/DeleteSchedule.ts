import { ScheduleActivity } from "@reeve/contract/catalog";
import { Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { Dialog } from "@reeve/ui-next/dialog";
import { describeFailure, FailureSchema } from "#api/failure";
import { OpenBook } from "#books/components/OpenBook";
import { Pane, PaneMessage } from "#pane/components/Pane";
import { notifyFailure } from "#toasts/services/Notify";
import { deletionText } from "../deletion.ts";
import { displayName } from "../schedules.ts";
import { DeleteSchedule as DeleteScheduleCommand } from "../services/DeleteSchedule.ts";

const DeleteScheduleMessage = UiSchema.TaggedEnum({
  ClickedDelete: {},
  Closed: {},
  FailedDelete: FailureSchema.fields,
});

export const DeleteSchedule = Html.component({
  name: "DeleteSchedule",
  props: Schema.Struct({ schedule: ScheduleActivity }),
  model: Schema.Null,
  message: DeleteScheduleMessage,
  reads: { book: OpenBook },
}).make({
  init: () => null,
  update: {
    ClickedDelete: ($) =>
      $.run(
        DeleteScheduleCommand.make({
          params: { book: $.reads.book.id, id: $.props.schedule.id },
        }).pipe(
          Command.match({
            onSuccess: () => DeleteScheduleMessage.Closed(),
            onFailure: (problem) => DeleteScheduleMessage.FailedDelete(describeFailure(problem)),
          }),
        ),
      ),
    Closed: ($) => $.send(Pane, PaneMessage.RequestedClose()),
    FailedDelete: ($, problem) => $.run(notifyFailure(problem)),
  },
  view: (h) =>
    Dialog(h, {
      key: "delete",
      open: true,
      class: "max-w-md",
      title: `Delete ${displayName(h.props.schedule)}?`,
      description: deletionText(h.props.schedule),
      onClose: DeleteScheduleMessage.Closed(),
      footer: [
        Button(h, { variant: "ghost" })
          .on("click", DeleteScheduleMessage.Closed())
          .children("Cancel"),
        Button(h, { variant: "destructive", loading: h.isRunning(DeleteScheduleCommand) })
          .on("click", DeleteScheduleMessage.ClickedDelete())
          .children("Delete"),
      ],
    }),
});
