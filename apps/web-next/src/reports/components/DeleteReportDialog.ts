import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { AlertDialog } from "@reeve/ui-next/dialog";
import { describeFailure, FailureSchema } from "#api/failure";
import { OpenBook } from "#books/components/OpenBook";
import { goToRoute } from "#navigation";
import { AppRoute } from "#routes";
import { notifyFailure } from "#toasts/services/Notify";
import { deletionNotice } from "../deletion.ts";
import { SavedReportUsage } from "../queries/SavedReportUsage.ts";
import { DeleteCustomReport } from "../services/DeleteCustomReport.ts";

export const DeleteReportMessage = UiSchema.TaggedEnum({
  Opened: {},
  ClickedDelete: {},
  Closed: {},
  SucceededDelete: {},
  FailedDelete: FailureSchema.fields,
});

export const DeleteReportEvents = UiSchema.TaggedEnum({ Closed: {} });

export const DeleteReportDialog = Html.component({
  name: "DeleteReportDialog",
  props: Schema.Struct({
    open: Schema.Boolean,
    report: Schema.Struct({ id: Schema.String, name: Schema.String }),
  }),
  model: Schema.Struct({ failed: Schema.Boolean }),
  message: DeleteReportMessage,
  events: DeleteReportEvents,
  reads: { book: OpenBook },
  queries: {
    usage: {
      query: SavedReportUsage,
      args: ({ props, reads }) =>
        props.open ? { params: { book: reads.book.id, id: props.report.id } } : undefined,
    },
  },
}).make({
  init: () => ({ failed: false }),
  onPropsChange: ({ open }, previous) =>
    open && !previous.open ? DeleteReportMessage.Opened() : undefined,
  update: {
    Opened: ($) => $.evolve({ failed: false }),
    ClickedDelete: ($) => {
      const usage = AsyncResult.getOrElse($.queries.usage, () => null);

      return usage === null
        ? $.model
        : $.run(
            DeleteCustomReport.make({
              params: { book: $.reads.book.id, id: $.props.report.id },
              payload: { expectedPlacementIds: usage.placements.map(({ id }) => id) },
            }).pipe(
              Command.match({
                onSuccess: () => DeleteReportMessage.SucceededDelete(),
                onFailure: (problem) => DeleteReportMessage.FailedDelete(describeFailure(problem)),
              }),
            ),
          );
    },
    Closed: ($) => $.emit(DeleteReportEvents.Closed()),
    SucceededDelete: ($) => $.emit(DeleteReportEvents.Closed()).run(goToRoute(AppRoute.Reports())),
    FailedDelete: ($, problem) => $.evolve({ failed: true }).run(notifyFailure(problem)),
  },
  view: (h, model) => {
    const { open, report } = h.props;
    const { usage } = h.queries;
    const failed = model.failed || AsyncResult.isFailure(usage);
    const placements = AsyncResult.getOrElse(usage, () => null)?.placements ?? null;
    const pending = usage.waiting || h.isRunning(DeleteCustomReport);

    return AlertDialog(h, {
      key: "delete",
      open,
      title: `Delete “${report.name}”?`,
      description: deletionNotice(placements, failed),
      onClose: DeleteReportMessage.Closed(),
      children: [
        placements === null || placements.length === 0
          ? null
          : h.ul
              .class("space-y-1 text-sm")
              .children(
                placements.map(({ id, pageName, title }) =>
                  h.li.key(id).children(`${pageName}: ${title}`),
                ),
              ),
      ],
      footer: [
        Button(h, { variant: "ghost" })
          .on("click", DeleteReportMessage.Closed())
          .children("Cancel"),
        Button(h, {
          variant: "destructive",
          disabled: placements === null || pending || failed,
        })
          .on("click", DeleteReportMessage.ClickedDelete())
          .children("Delete"),
      ],
    });
  },
});
