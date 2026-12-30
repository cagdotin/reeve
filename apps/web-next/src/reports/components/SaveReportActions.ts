import { SavedReport, SavedReportDefinition } from "@reeve/contract/catalog";
import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { AlertDialog } from "@reeve/ui-next/dialog";
import { Icon } from "@reeve/ui-next/icon";
import { ChevronDown, Save } from "@reeve/ui-next/icons";
import { Menu } from "@reeve/ui-next/menu";
import { writeTo } from "#api/book-data";
import { describeFailure, FailureSchema } from "#api/failure";
import { OpenBook } from "#books/components/OpenBook";
import { NameDialog } from "#components/NameDialog";
import { notifyFailure } from "#toasts/services/Notify";
import { ReportRoute } from "../exploration.ts";
import { changeSearch } from "../explore.ts";
import { SavedReportUsage } from "../queries/SavedReportUsage.ts";
import { newReportName, saveConsequence, updatePayload } from "../saving.ts";
import { CreateSavedReport } from "../services/CreateSavedReport.ts";
import { UpdateSavedReport } from "../services/UpdateSavedReport.ts";
import { MissingReportAlert } from "./MissingReportAlert.ts";

const SAVE_AS = "save-as";

const REVERT = "revert";

const SaveReportMessage = UiSchema.TaggedEnum({
  ClickedSave: {},
  ConfirmedSave: {},
  RequestedSaveAs: {},
  PickedItem: { value: Schema.String },
  ClosedConfirm: {},
  ClosedName: {},
  NamedReport: { name: Schema.String },
  SucceededUpdate: {},
  SucceededCreate: { id: Schema.String },
  FailedSave: FailureSchema.fields,
});

const SaveReportDefinition = Html.component({
  name: "SaveReportActions",
  props: Schema.Struct({
    route: ReportRoute,
    name: Schema.String,
    saved: Schema.NullOr(SavedReport),
    missing: Schema.Boolean,
    dirty: Schema.Boolean,
    definition: SavedReportDefinition,
  }),
  model: Schema.Struct({ asking: Schema.Boolean, naming: Schema.Boolean }),
  message: SaveReportMessage,
  reads: { book: OpenBook },
  queries: {
    usage: {
      query: SavedReportUsage,
      args: ({ props, reads }) =>
        props.saved === null || !props.dirty
          ? undefined
          : { params: { book: reads.book.id, id: props.saved.id } },
    },
  },
});

const handles = SaveReportDefinition.update(($) => $.model);

const failed = (problem: { readonly message: string }) =>
  SaveReportMessage.FailedSave(describeFailure(problem));

const update = ($: Parameters<typeof handles>[0]) => {
  const { definition, name, saved } = $.props;

  return saved === null
    ? $.evolve({ asking: false })
    : $.evolve({ asking: false }).run(
        UpdateSavedReport.make({
          params: { book: $.reads.book.id, id: saved.id },
          payload: updatePayload(definition, name),
        }).pipe(
          Command.match({
            onSuccess: () => SaveReportMessage.SucceededUpdate(),
            onFailure: failed,
          }),
        ),
      );
};

export const SaveReportActions = SaveReportDefinition.make({
  init: () => ({ asking: false, naming: false }),
  update: ($, message) =>
    SaveReportMessage.match(message, {
      ClickedSave: () => {
        if ($.props.saved === null) {
          return $.evolve({ naming: true });
        }

        const unused = AsyncResult.match($.queries.usage, {
          onInitial: () => false,
          onFailure: () => false,
          onSuccess: ({ value }) => value.placements.length === 0,
        });

        return unused ? update($) : $.evolve({ asking: true });
      },
      ConfirmedSave: () => update($),
      RequestedSaveAs: () => $.set({ asking: false, naming: true }),
      PickedItem: ({ value }) =>
        value === SAVE_AS
          ? $.evolve({ naming: true })
          : $.run(changeSearch($.props.route, { explore: undefined })),
      ClosedConfirm: () => $.evolve({ asking: false }),
      ClosedName: () => $.evolve({ naming: false }),
      NamedReport: ({ name }) =>
        $.evolve({ naming: false }).run(
          CreateSavedReport.make(
            writeTo($.reads.book, { name, definition: $.props.definition }),
          ).pipe(
            Command.match({
              onSuccess: ({ id }) => SaveReportMessage.SucceededCreate({ id }),
              onFailure: failed,
            }),
          ),
        ),
      SucceededUpdate: () => $.run(changeSearch($.props.route, { explore: undefined })),
      SucceededCreate: ({ id }) =>
        $.run(changeSearch($.props.route, { report: id, explore: undefined, scope: undefined })),
      FailedSave: (problem) => $.run(notifyFailure(problem)),
    }),
  view: (h, model) => {
    const { dirty, missing, name, saved } = h.props;
    const placements = AsyncResult.getOrElse(h.queries.usage, () => null)?.placements ?? null;
    const updates = saved !== null;

    return h.div.class("contents").children(
      missing ? MissingReportAlert(h) : null,
      Button(h, {
        variant: dirty ? "default" : "ghost",
        disabled: updates && !dirty,
        loading: h.isRunning(UpdateSavedReport) || h.isRunning(CreateSavedReport),
      })
        .on("click", SaveReportMessage.ClickedSave())
        .children(
          Icon(h, Save),
          h.span.class("max-md:sr-only").children(updates ? "Save report" : "Save as new report"),
        ),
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
          open: model.naming,
          title: "Save as new report",
          name: newReportName(name, saved),
        },
        onEmit: {
          Saved: ({ name: picked }) => SaveReportMessage.NamedReport({ name: picked }),
          Closed: () => SaveReportMessage.ClosedName(),
        },
      }),
      AlertDialog(h, {
        key: "confirm-save",
        open: model.asking,
        title: `Save “${saved?.name ?? ""}”?`,
        description: saveConsequence(placements),
        onClose: SaveReportMessage.ClosedConfirm(),
        children: [
          h.ul
            .class("space-y-1 px-6 text-sm")
            .children(
              (placements ?? []).map((placement) =>
                h.li.key(placement.id).children(`${placement.pageName}: ${placement.title}`),
              ),
            ),
        ],
        footer: [
          Button(h, { variant: "ghost" })
            .on("click", SaveReportMessage.ClosedConfirm())
            .children("Cancel"),
          Button(h, { variant: "outline" })
            .on("click", SaveReportMessage.RequestedSaveAs())
            .children("Save as new report"),
          Button(h).on("click", SaveReportMessage.ConfirmedSave()).children("Save report"),
        ],
      }),
    );
  },
});
