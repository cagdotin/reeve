import { AccountScope } from "@reeve/contract/catalog";
import { Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui/button";
import { Icon } from "@reeve/ui/icon";
import { ChevronDown } from "@reeve/ui/icons";
import { Menu } from "@reeve/ui/menu";
import type { MenuGroup } from "@reeve/ui/menu";
import { writeAt, writeTo } from "#api/book-data";
import { whenDone } from "#api/operation";
import { CreateSavedReport, UpdateSavedReport, UpdateWidget } from "#api/operations";
import { OpenBook } from "#books/components/OpenBook";
import { NameDialog } from "#components/NameDialog";
import { goToRoute, replaceWith } from "#navigation";
import { AppRoute } from "#routes";
import { CustomSettings } from "../custom-options.ts";
import { changeCustomSearch, CustomRoute } from "../explore-custom.ts";
import { saveLabel, widgetPayload } from "../saving.ts";
import { isWidget, ReportSource } from "../source.ts";
import type { ReportSourceValue } from "../source.ts";
import { DeleteReportDialog } from "./DeleteReportDialog.ts";

const SaveItem = Schema.Literals(["save", "revert", "save-as", "rename", "delete", "new"]);

const isSaveItem = Schema.is(SaveItem);

export const SaveCustomMessage = UiSchema.TaggedEnum({
  PickedItem: { item: SaveItem },
  NamedReport: { name: Schema.String },
  ClosedDialog: {},
  SucceededUpdate: {},
  SucceededCreate: { id: Schema.String },
});

const SaveCustomDefinition = Html.component({
  name: "SaveCustomReport",
  props: Schema.Struct({
    route: CustomRoute,
    saved: Schema.NullOr(ReportSource),
    dirty: Schema.Boolean,
    settings: CustomSettings,
    scope: AccountScope,
  }),
  model: Schema.Struct({
    dialog: Schema.NullOr(Schema.Literals(["save-as", "rename", "delete"])),
  }),
  message: SaveCustomMessage,
  reads: { book: OpenBook },
});

const handles = SaveCustomDefinition.update(($) => $.model);

const revert = ($: Parameters<typeof handles>[0]) =>
  $.run(changeCustomSearch($.props.route, { explore: undefined }));

const update = ($: Parameters<typeof handles>[0]) => {
  const { saved, settings } = $.props;
  if (saved === null) {
    return $.model;
  }
  const done = whenDone(() => SaveCustomMessage.SucceededUpdate());
  return isWidget(saved)
    ? $.run(
        UpdateWidget.make(
          writeAt($.reads.book, saved.id, widgetPayload(saved, settings, saved.name)),
        ).pipe(Command.map(done)),
      )
    : $.run(
        UpdateSavedReport.make(writeAt($.reads.book, saved.id, { settings })).pipe(
          Command.map(done),
        ),
      );
};

const rename = ($: Parameters<typeof handles>[0], saved: ReportSourceValue, picked: string) => {
  const closed = $.evolve({ dialog: null });
  return isWidget(saved)
    ? closed.run(
        UpdateWidget.make(
          writeAt($.reads.book, saved.id, { config: { ...saved.config, title: picked } }),
        ).pipe(Command.asNoop),
      )
    : closed.run(
        UpdateSavedReport.make(writeAt($.reads.book, saved.id, { name: picked })).pipe(
          Command.asNoop,
        ),
      );
};

const name = ($: Parameters<typeof handles>[0], picked: string) => {
  const { saved, scope, settings } = $.props;
  return $.model.dialog === "rename" && saved !== null
    ? rename($, saved, picked)
    : $.evolve({ dialog: null }).run(
        CreateSavedReport.make(
          writeTo($.reads.book, {
            name: picked,
            definition: { version: 1, type: "custom", settings, scope: { accounts: scope } },
          }),
        ).pipe(Command.map(whenDone(({ id }) => SaveCustomMessage.SucceededCreate({ id })))),
      );
};

const itemsFor = (saved: ReportSourceValue | null, dirty: boolean): readonly MenuGroup[] => [
  {
    id: "saves",
    items:
      saved === null
        ? [{ value: "save-as", label: "Save new report…" }]
        : [
            { value: "save", label: saveLabel(saved), disabled: !dirty },
            { value: "revert", label: "Revert changes", disabled: !dirty },
            { value: "save-as", label: "Save as new report…" },
            { value: "rename", label: "Rename…" },
          ],
  },
  ...(saved !== null && !isWidget(saved)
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

const renameTitle = (saved: ReportSourceValue | null) =>
  isWidget(saved) ? "Rename widget" : "Rename report";

export const SaveCustomReport = SaveCustomDefinition.make({
  init: () => ({ dialog: null }),
  update: ($, message) =>
    SaveCustomMessage.match(message, {
      PickedItem: ({ item }) =>
        ({
          save: () => update($),
          revert: () => revert($),
          "save-as": () => $.evolve({ dialog: "save-as" }),
          rename: () => $.evolve({ dialog: "rename" }),
          delete: () => $.evolve({ dialog: "delete" }),
          new: () => $.run(goToRoute(AppRoute.ReportCustom())),
        })[item](),
      NamedReport: ({ name: picked }) => name($, picked),
      ClosedDialog: () => $.evolve({ dialog: null }),
      SucceededUpdate: () => revert($),
      SucceededCreate: ({ id }) => $.run(replaceWith(AppRoute.ReportCustom({ search: { id } }))),
    }),
  view: (h, { dialog }) => {
    const { dirty, saved } = h.props;
    const renaming = dialog === "rename";
    const closed = SaveCustomMessage.ClosedDialog();
    return h.div.class("contents").children(
      Menu(h, {
        key: "saves",
        align: "end",
        groups: itemsFor(saved, dirty),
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
          title: renaming ? renameTitle(saved) : "Save report",
          name: renaming ? (saved?.name ?? "") : "",
        },
        onEmit: {
          Saved: ({ name: picked }) => SaveCustomMessage.NamedReport({ name: picked }),
          Closed: () => closed,
        },
      }),
      saved !== null && !isWidget(saved)
        ? DeleteReportDialog(h, {
            props: { open: dialog === "delete", report: { id: saved.id, name: saved.name } },
            onEmit: { Closed: () => closed },
          })
        : null,
    );
  },
});
