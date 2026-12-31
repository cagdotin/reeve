import { Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui/button";
import { AlertDialog } from "@reeve/ui/dialog";
import { whenDone } from "#api/operation";
import { DeleteSavedReport } from "#api/operations";
import { OpenBook } from "#books/components/OpenBook";
import { goToRoute } from "#navigation";
import { AppRoute } from "#routes";

export const DeleteReportMessage = UiSchema.TaggedEnum({
  ClickedDelete: {},
  Closed: {},
  SucceededDelete: {},
});

export const DeleteReportEvents = UiSchema.TaggedEnum({ Closed: {} });

export const DeleteReportDialog = Html.component({
  name: "DeleteReportDialog",
  props: Schema.Struct({
    open: Schema.Boolean,
    report: Schema.Struct({ id: Schema.String, name: Schema.String }),
  }),
  model: Schema.Null,
  message: DeleteReportMessage,
  events: DeleteReportEvents,
  reads: { book: OpenBook },
}).make({
  init: () => null,
  update: {
    ClickedDelete: ($) =>
      $.run(
        DeleteSavedReport.make({
          params: { book: $.reads.book.id, id: $.props.report.id },
        }).pipe(Command.map(whenDone(() => DeleteReportMessage.SucceededDelete()))),
      ),
    Closed: ($) => $.emit(DeleteReportEvents.Closed()),
    SucceededDelete: ($) => $.emit(DeleteReportEvents.Closed()).run(goToRoute(AppRoute.Reports())),
  },
  view: (h) => {
    const { open, report } = h.props;
    return AlertDialog(h, {
      key: "delete",
      open,
      title: `Delete “${report.name}”?`,
      description: "Widgets made from it stay on your dashboards as they are.",
      onClose: DeleteReportMessage.Closed(),
      footer: [
        Button(h, { variant: "destructive", loading: h.isRunning(DeleteSavedReport) })
          .on("click", DeleteReportMessage.ClickedDelete())
          .children("Delete"),
      ],
    });
  },
});
