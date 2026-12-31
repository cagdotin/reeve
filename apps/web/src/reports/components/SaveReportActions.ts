import { SavedReportDefinition } from "@reeve/contract/catalog";
import { Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui/button";
import { Icon } from "@reeve/ui/icon";
import { ChevronDown, Save } from "@reeve/ui/icons";
import { Menu } from "@reeve/ui/menu";
import { writeAt, writeTo } from "#api/book-data";
import { whenDone } from "#api/operation";
import { CreateSavedReport, UpdateSavedReport, UpdateWidget } from "#api/operations";
import { OpenBook } from "#books/components/OpenBook";
import { NameDialog } from "#components/NameDialog";
import { ReportRoute } from "../exploration.ts";
import { changeSearch } from "../explore.ts";
import { newReportName, saveLabel, updatePayload, widgetPayload } from "../saving.ts";
import { isWidget, ReportSource } from "../source.ts";
import { DeleteReportDialog } from "./DeleteReportDialog.ts";
import { MissingReportAlert } from "./MissingReportAlert.ts";

const SAVE_AS = "save-as";

const REVERT = "revert";

const DELETE = "delete";

const DialogSchema = Schema.Literals(["name", "delete"]);

const SaveReportMessage = UiSchema.TaggedEnum({
  ClickedSave: {},
  PickedItem: { value: Schema.String },
  ClosedDialog: {},
  NamedReport: { name: Schema.String },
  SucceededUpdate: {},
  SucceededCreate: { id: Schema.String },
});

const SaveReportDefinition = Html.component({
  name: "SaveReportActions",
  props: Schema.Struct({
    route: ReportRoute,
    name: Schema.String,
    saved: Schema.NullOr(ReportSource),
    missing: Schema.Boolean,
    dirty: Schema.Boolean,
    definition: SavedReportDefinition,
  }),
  model: Schema.Struct({ dialog: Schema.NullOr(DialogSchema) }),
  message: SaveReportMessage,
  reads: { book: OpenBook },
});

const handles = SaveReportDefinition.update(($) => $.model);

const save = ($: Parameters<typeof handles>[0]) => {
  const {
    definition: { settings },
    name,
    saved,
  } = $.props;
  if (saved === null) {
    return $.set({ dialog: "name" });
  }
  const done = whenDone(() => SaveReportMessage.SucceededUpdate());
  return isWidget(saved)
    ? $.run(
        UpdateWidget.make(
          writeAt($.reads.book, saved.id, widgetPayload(saved, settings, name)),
        ).pipe(Command.map(done)),
      )
    : $.run(
        UpdateSavedReport.make(writeAt($.reads.book, saved.id, updatePayload(settings, name))).pipe(
          Command.map(done),
        ),
      );
};

const pick = ($: Parameters<typeof handles>[0], value: string) => {
  if (value === REVERT) {
    return $.run(changeSearch($.props.route, { explore: undefined }));
  }
  return $.set({ dialog: value === DELETE ? "delete" : "name" });
};

export const SaveReportActions = SaveReportDefinition.make({
  init: () => ({ dialog: null }),
  update: ($, message) =>
    SaveReportMessage.match(message, {
      ClickedSave: () => save($),
      PickedItem: ({ value }) => pick($, value),
      ClosedDialog: () => $.set({ dialog: null }),
      NamedReport: ({ name }) =>
        $.set({ dialog: null }).run(
          CreateSavedReport.make(
            writeTo($.reads.book, { name, definition: $.props.definition }),
          ).pipe(Command.map(whenDone(({ id }) => SaveReportMessage.SucceededCreate({ id })))),
        ),
      SucceededUpdate: () => $.run(changeSearch($.props.route, { explore: undefined })),
      SucceededCreate: ({ id }) =>
        $.run(
          changeSearch($.props.route, {
            report: id,
            widget: undefined,
            explore: undefined,
            scope: undefined,
          }),
        ),
    }),
  view: (h, model) => {
    const { dirty, missing, name, route, saved } = h.props;
    const updates = saved !== null;
    return h.div.class("contents").children(
      missing ? MissingReportAlert(h, route.search.widget !== undefined) : null,
      Button(h, {
        variant: dirty ? "default" : "ghost",
        disabled: updates && !dirty,
        loading:
          h.isRunning(UpdateSavedReport) ||
          h.isRunning(UpdateWidget) ||
          h.isRunning(CreateSavedReport),
      })
        .on("click", SaveReportMessage.ClickedSave())
        .children(Icon(h, Save), h.span.class("max-md:sr-only").children(saveLabel(saved))),
      Menu(h, {
        key: "more-saves",
        align: "end",
        groups: [
          {
            id: "saves",
            items: [
              ...(updates ? [{ value: SAVE_AS, label: "Save as new report…" }] : []),
              {
                value: REVERT,
                label: updates ? "Revert to saved" : "Reset to defaults",
                disabled: !dirty,
              },
            ],
          },
          ...(saved !== null && !isWidget(saved)
            ? [
                {
                  id: "delete",
                  separated: true,
                  items: [{ value: DELETE, label: "Delete report…", danger: true }],
                },
              ]
            : []),
        ],
        onPick: (value) => SaveReportMessage.PickedItem({ value }),
        trigger: (trigger) =>
          trigger({
            element: Button(h, { variant: "ghost", size: "icon" })
              .attr("aria-label", "More ways to save")
              .children(Icon(h, ChevronDown)),
          }),
      }),
      NameDialog(h, {
        key: "save-as",
        props: {
          open: model.dialog === "name",
          title: "Save as new report",
          name: newReportName(name, saved),
        },
        onEmit: {
          Saved: ({ name: picked }) => SaveReportMessage.NamedReport({ name: picked }),
          Closed: () => SaveReportMessage.ClosedDialog(),
        },
      }),
      saved !== null && !isWidget(saved)
        ? DeleteReportDialog(h, {
            props: { open: model.dialog === "delete", report: { id: saved.id, name: saved.name } },
            onEmit: { Closed: () => SaveReportMessage.ClosedDialog() },
          })
        : null,
    );
  },
});
