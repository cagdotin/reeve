import { AccountScope, SavedReport, SavedReportDefinition } from "@reeve/contract/catalog";
import { Schema } from "effect";
import type { View } from "effect/ui";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { Icon } from "@reeve/ui-next/icon";
import { Pencil, Save } from "@reeve/ui-next/icons";
import { ListAccounts } from "#accounts/queries/ListAccounts";
import { inBook } from "#api/book-data";
import { OpenBook } from "#books/components/OpenBook";
import { NameDialog } from "#components/NameDialog";
import type { AppRouteValue } from "#routes";
import { Page, QueryBody } from "#shell/components/Page";
import type { Loaded } from "#shell/components/Page";
import { ReportRoute } from "../exploration.ts";
import { changeSearch } from "../explore.ts";
import { ReportSelector } from "./ReportSelector.ts";
import { ScopeAlert } from "./scope-alert.ts";
import { SaveReportActions } from "./SaveReportActions.ts";

const ReportShellMessage = UiSchema.TaggedEnum({
  ClickedRename: {},
  ClosedRename: {},
  Renamed: { name: Schema.String },
  ClickedSavedAccounts: {},
});

export const ReportShellEvents = UiSchema.TaggedEnum({ Renamed: { name: Schema.String } });

export const ReportShell = Html.component({
  name: "ReportShell",
  props: Schema.Struct({
    route: ReportRoute,
    name: Schema.String,
    saved: Schema.NullOr(SavedReport),
    missing: Schema.Boolean,
    dirty: Schema.Boolean,
    explored: Schema.NullOr(AccountScope),
    definition: SavedReportDefinition,
    bare: Schema.optional(Schema.Boolean),
  }),
  model: Schema.Struct({ renaming: Schema.Boolean }),
  message: ReportShellMessage,
  events: ReportShellEvents,
  reads: { book: OpenBook },
  queries: {
    accounts: {
      query: ListAccounts,
      args: ({ props, reads }) =>
        props.explored?.mode === "selected" ? inBook(reads.book, {}) : undefined,
    },
  },
  slots: ["actions", "controls", "filters", "body"],
}).make({
  init: () => ({ renaming: false }),
  update: {
    ClickedRename: ($) => $.evolve({ renaming: true }),
    ClosedRename: ($) => $.evolve({ renaming: false }),
    Renamed: ($, { name }) =>
      $.evolve({ renaming: false }).emit(ReportShellEvents.Renamed({ name })),
    ClickedSavedAccounts: ($) => $.run(changeSearch($.props.route, { scope: undefined })),
  },
  view: (h, model) => {
    const { bare = false, definition, dirty, explored, missing, name, route, saved } = h.props;

    return Page(h, {
      title: name,
      context: ReportSelector(h, { props: { name, route } }),
      actions: h.div.class("contents").children(
        h.slots.actions,
        saved === null
          ? null
          : Button(h, { variant: "ghost" })
              .on("click", ReportShellMessage.ClickedRename())
              .children(Icon(h, Pencil), h.span.class("max-md:hidden").children("Rename")),
        NameDialog(h, {
          key: "rename",
          props: { open: model.renaming, title: "Rename report", name },
          onEmit: {
            Saved: ({ name: next }) => ReportShellMessage.Renamed({ name: next }),
            Closed: () => ReportShellMessage.ClosedRename(),
          },
        }),
        SaveReportActions(h, {
          props: { route, name, saved, missing, dirty, definition },
        }),
      ),
      children: [
        explored === null
          ? null
          : ScopeAlert(h, {
              explored,
              accounts: h.queries.accounts,
              onReset: ReportShellMessage.ClickedSavedAccounts(),
            }),
        bare
          ? null
          : h.div
              .class("grid gap-2 pt-1 pb-4")
              .children(
                h.div.class("flex flex-wrap items-center gap-2").children(h.slots.controls),
                h.slots.filters,
              ),
        h.div.class("grid grid-cols-[minmax(0,1fr)] gap-5").children(h.slots.body),
      ],
    });
  },
});

export interface ReportLoadingOptions<M, R> {
  readonly name: string;
  readonly route: AppRouteValue;
  readonly result: Loaded<unknown>;
  readonly actions?: View.Content<M, R>;
}

export const ReportLoading = <M, R = never>(
  h: Html.H<M>,
  { actions, name, result, route }: ReportLoadingOptions<M, R>,
) =>
  Page(h, {
    title: name,
    context: ReportSelector(h, { props: { name, route } }),
    actions: h.div
      .class("contents")
      .children(
        actions ?? null,
        Button(h, { variant: "ghost", disabled: true }).children(Icon(h, Save), "Save report"),
      ),
    children: [QueryBody(h, result, () => h.div)],
  });
