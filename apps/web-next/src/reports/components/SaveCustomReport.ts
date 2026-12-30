import { AccountScope, SavedReport } from "@reeve/contract/catalog";
import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { Icon } from "@reeve/ui-next/icon";
import { ChevronDown } from "@reeve/ui-next/icons";
import { Menu } from "@reeve/ui-next/menu";
import type { MenuGroup } from "@reeve/ui-next/menu";
import { writeTo } from "#api/book-data";
import { describeFailure, FailureSchema } from "#api/failure";
import { OpenBook } from "#books/components/OpenBook";
import { NameDialog } from "#components/NameDialog";
import { goToRoute, replaceWith } from "#navigation";
import { AppRoute } from "#routes";
import { notifyFailure } from "#toasts/services/Notify";
import { CustomSettings } from "../custom-options.ts";
import { changeCustomSearch, CustomRoute } from "../explore-custom.ts";
import { SavedReportUsage } from "../queries/SavedReportUsage.ts";
import { CreateSavedReport } from "../services/CreateSavedReport.ts";
import { UpdateSavedReport } from "../services/UpdateSavedReport.ts";
import { DeleteReportDialog } from "./DeleteReportDialog.ts";
import { SavePrompt } from "./save-prompt.ts";

const SaveItem = Schema.Literals(["save", "revert", "save-as", "rename", "delete", "new"]);

const isSaveItem = Schema.is(SaveItem);

export const SaveCustomMessage = UiSchema.TaggedEnum({
  PickedItem: { item: SaveItem },
  ConfirmedSave: {},
  RequestedSaveAs: {},
  NamedReport: { name: Schema.String },
  ClosedDialog: {},
  SucceededUpdate: {},
  SucceededRename: {},
  SucceededCreate: { id: Schema.String },
  FailedSave: FailureSchema.fields,
});

const SaveCustomDefinition = Html.component({
  name: "SaveCustomReport",
  props: Schema.Struct({
    route: CustomRoute,
    saved: Schema.NullOr(SavedReport),
    dirty: Schema.Boolean,
    settings: CustomSettings,
    scope: AccountScope,
  }),
  model: Schema.Struct({
    dialog: Schema.NullOr(Schema.Literals(["save-as", "rename", "confirm", "delete"])),
  }),
  message: SaveCustomMessage,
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

const handles = SaveCustomDefinition.update(($) => $.model);

const failed = (problem: { readonly message: string }) =>
  SaveCustomMessage.FailedSave(describeFailure(problem));

const revert = ($: Parameters<typeof handles>[0]) =>
  $.run(changeCustomSearch($.props.route, { explore: undefined }));

const update = ($: Parameters<typeof handles>[0]) => {
  const { saved, settings } = $.props;
  const closed = $.evolve({ dialog: null });

  return saved === null
    ? closed
    : closed.run(
        UpdateSavedReport.make({
          params: { book: $.reads.book.id, id: saved.id },
          payload: { settings },
        }).pipe(
          Command.match({
            onSuccess: () => SaveCustomMessage.SucceededUpdate(),
            onFailure: failed,
          }),
        ),
      );
};

const name = ($: Parameters<typeof handles>[0], picked: string) => {
  const { saved, scope, settings } = $.props;
  const closed = $.evolve({ dialog: null });

  return $.model.dialog === "rename" && saved !== null
    ? closed.run(
        UpdateSavedReport.make({
          params: { book: $.reads.book.id, id: saved.id },
          payload: { name: picked },
        }).pipe(
          Command.match({
            onSuccess: () => SaveCustomMessage.SucceededRename(),
            onFailure: failed,
          }),
        ),
      )
    : closed.run(
        CreateSavedReport.make(
          writeTo($.reads.book, {
            name: picked,
            definition: { version: 1, type: "custom", settings, scope: { accounts: scope } },
          }),
        ).pipe(
          Command.match({
            onSuccess: ({ id }) => SaveCustomMessage.SucceededCreate({ id }),
            onFailure: failed,
          }),
        ),
      );
};

const itemsFor = (saved: boolean, dirty: boolean): readonly MenuGroup[] => [
  {
    id: "saves",
    items: saved
      ? [
          { value: "save", label: "Save report", disabled: !dirty },
          { value: "revert", label: "Revert changes", disabled: !dirty },
          { value: "save-as", label: "Save as new report…" },
          { value: "rename", label: "Rename…" },
        ]
      : [{ value: "save-as", label: "Save new report…" }],
  },
  ...(saved
    ? [
        {
          id: "delete",
          separated: true,
          items: [{ value: "delete", label: "Delete report…", danger: true }],
        },
      ]
    : []),
  { id: "new", separated: true, items: [{ value: "new", label: "New report" }] },
];

const triggerText = (saved: boolean, dirty: boolean) => {
  if (!saved) {
    return "Save";
  }

  return dirty ? "Unsaved changes" : "Saved";
};

export const SaveCustomReport = SaveCustomDefinition.make({
  init: () => ({ dialog: null }),
  update: ($, message) =>
    SaveCustomMessage.match(message, {
      PickedItem: ({ item }) =>
        ({
          save: () => {
            const unused = AsyncResult.match($.queries.usage, {
              onInitial: () => false,
              onFailure: () => false,
              onSuccess: ({ value }) => value.placements.length === 0,
            });

            return unused ? update($) : $.evolve({ dialog: "confirm" });
          },
          revert: () => revert($),
          "save-as": () => $.evolve({ dialog: "save-as" }),
          rename: () => $.evolve({ dialog: "rename" }),
          delete: () => $.evolve({ dialog: "delete" }),
          new: () => $.run(goToRoute(AppRoute.ReportCustom())),
        })[item](),
      ConfirmedSave: () => update($),
      RequestedSaveAs: () => $.evolve({ dialog: "save-as" }),
      NamedReport: ({ name: picked }) => name($, picked),
      ClosedDialog: () => $.evolve({ dialog: null }),
      SucceededUpdate: () => revert($),
      SucceededRename: () => $.model,
      SucceededCreate: ({ id }) => $.run(replaceWith(AppRoute.ReportCustom({ search: { id } }))),
      FailedSave: (problem) => $.run(notifyFailure(problem)),
    }),
  view: (h, { dialog }) => {
    const { dirty, saved } = h.props;
    const placements = AsyncResult.getOrElse(h.queries.usage, () => null)?.placements ?? null;
    const renaming = dialog === "rename";
    const closed = SaveCustomMessage.ClosedDialog();

    return h.div.class("contents").children(
      Menu(h, {
        key: "saves",
        align: "end",
        groups: itemsFor(saved !== null, dirty),
        onPick: (item) => (isSaveItem(item) ? SaveCustomMessage.PickedItem({ item }) : undefined),
        trigger: (trigger) =>
          trigger({
            element: Button(h, { variant: dirty ? "default" : "ghost" }).children(
              triggerText(saved !== null, dirty),
              Icon(h, ChevronDown),
            ),
          }),
      }),
      NameDialog(h, {
        key: "name",
        props: {
          open: renaming || dialog === "save-as",
          title: renaming ? "Rename report" : "Save report",
          name: renaming ? (saved?.name ?? "") : "",
        },
        onEmit: {
          Saved: ({ name: picked }) => SaveCustomMessage.NamedReport({ name: picked }),
          Closed: () => closed,
        },
      }),
      SavePrompt(h, {
        open: dialog === "confirm",
        name: saved?.name ?? "",
        placements,
        onClose: closed,
        onSaveAs: SaveCustomMessage.RequestedSaveAs(),
        onSave: SaveCustomMessage.ConfirmedSave(),
      }),
      saved === null
        ? null
        : DeleteReportDialog(h, {
            props: { open: dialog === "delete", report: { id: saved.id, name: saved.name } },
            onEmit: { Closed: () => closed },
          }),
    );
  },
});
