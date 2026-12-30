import { DiscoveredSchedule } from "@reeve/contract/catalog";
import type { ScheduleActivity, ScheduleOverview } from "@reeve/contract/catalog";
import { today } from "@reeve/contract/rules";
import { Layer, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { Icon } from "@reeve/ui-next/icon";
import { Plus } from "@reeve/ui-next/icons";
import { ScopeNote } from "#accounts/components/ScopeNote";
import { rescoped, scopeAt, scopedAccount, scopeInput } from "#accounts/scope";
import { inBook } from "#api/book-data";
import { describeFailure, FailureSchema } from "#api/failure";
import { OpenBook } from "#books/components/OpenBook";
import { money } from "#books/format";
import { ListCategories } from "#categories/queries/ListCategories";
import { AttentionAlerts } from "#components/attention";
import { facetCount, FacetValueSchema, sameFilters, withFacet } from "#components/facet-values";
import { Facets } from "#components/Facets";
import { nextSort } from "#components/insights";
import { FilterBar, TableEmpty } from "#components/table";
import { goToRoute } from "#navigation";
import { Pane } from "#pane/components/Pane";
import { AppRoute } from "#routes";
import { isLoaded, Page, QueryBody } from "#shell/components/Page";
import { PageAlert } from "#shell/components/PageAlert";
import { notifyFailure } from "#toasts/services/Notify";
import { draftOf } from "../draft.ts";
import { openedFields } from "../form.ts";
import type { ScheduleDraft } from "../form.ts";
import { DismissedKeys } from "../queries/DismissedKeys.ts";
import { FindSchedules } from "../queries/FindSchedules.ts";
import { PreviewRecurrence } from "../queries/PreviewRecurrence.ts";
import { ScheduleActivity as ScheduleActivityQuery } from "../queries/ScheduleActivity.ts";
import { schedulePane, ScheduleRequestSchema } from "../request.ts";
import { RowActionSchema } from "../row-actions.ts";
import {
  attentionItems,
  DEFAULT_SORT,
  DESCENDING_FIRST,
  foundKey,
  groupByUrgency,
  matchesSearch,
  netLabel,
  newCandidates,
  passesFilters,
  scheduleFilterGroups,
  ScheduleSortKeySchema,
  sortSchedules,
} from "../schedules.ts";
import { CompleteSchedule } from "../services/CompleteSchedule.ts";
import { CreateSchedule } from "../services/CreateSchedule.ts";
import { DeleteSchedule as DeleteScheduleCommand } from "../services/DeleteSchedule.ts";
import { Dismissed } from "../services/Dismissed.ts";
import { PostSchedule } from "../services/PostSchedule.ts";
import { RestoreSchedule } from "../services/RestoreSchedule.ts";
import { SaveDismissed } from "../services/SaveDismissed.ts";
import { SkipScheduleDate } from "../services/SkipScheduleDate.ts";
import { UpdateSchedule } from "../services/UpdateSchedule.ts";
import { DeleteSchedule } from "./DeleteSchedule.ts";
import { FoundDialog } from "./found-dialog.ts";
import { ScheduleEditor } from "./ScheduleEditor.ts";
import { ScheduleRow, SchedulesHeader, UrgencyHeading } from "./schedules-table.ts";

const FORECAST_DAYS = 90;

const SchedulesPageModel = Schema.Struct({
  sort: Schema.Struct({ key: ScheduleSortKeySchema, descending: Schema.Boolean }),
  query: Schema.String,
  filters: FacetValueSchema,
  reviewing: Schema.Boolean,
});

export const SchedulesPageMessage = UiSchema.TaggedEnum({
  RequestedPane: { request: ScheduleRequestSchema },
  RequestedDialog: { request: ScheduleRequestSchema },
  ChangedScope: {},
  ClickedSort: { key: ScheduleSortKeySchema },
  UpdatedQuery: { query: Schema.String },
  ChangedFilters: { filters: FacetValueSchema },
  ClickedCheck: { filters: FacetValueSchema },
  ClickedReview: {},
  ClosedReview: {},
  PickedFound: { found: DiscoveredSchedule },
  HidFound: { key: Schema.String },
  ClickedRestore: {},
  ClickedAllAccounts: {},
  RequestedAction: { id: Schema.String, action: RowActionSchema },
  FailedAction: FailureSchema.fields,
});

const reported = {
  onSuccess: () => Component.noop,
  onFailure: (problem: { readonly message: string }) =>
    SchedulesPageMessage.FailedAction(describeFailure(problem)),
};

export const SchedulesPageDefinition = Html.component({
  name: "SchedulesPage",
  props: Schema.Struct({ route: AppRoute.subset(["Schedules"]) }),
  model: SchedulesPageModel,
  message: SchedulesPageMessage,
  reads: { book: OpenBook, pane: Pane },
  queries: {
    overview: {
      query: ScheduleActivityQuery,
      args: ({ props, reads }) =>
        inBook(reads.book, { ...scopeInput(scopeAt(props.route)), days: FORECAST_DAYS }),
    },
    found: {
      query: FindSchedules,
      args: ({ props, reads }) => inBook(reads.book, scopeInput(scopeAt(props.route))),
    },
    dismissed: { query: DismissedKeys, args: ({ reads }) => ({ book: reads.book.id }) },
  },
});

const editing = (schedule: ScheduleActivity) =>
  SchedulesPageMessage.RequestedPane({ request: ScheduleRequestSchema.Editing({ schedule }) });

const emptyText = (narrowed: boolean, total: number, scope: string) => {
  if (narrowed) {
    return "No schedule matches.";
  }

  if (total > 0) {
    return "Every schedule is completed. The status filter shows them.";
  }

  return scope === "all"
    ? "Schedules track bills and paychecks you expect."
    : "No schedule posts to these accounts.";
};

const list = SchedulesPageDefinition.fragment(
  (
    h,
    { filters, query, sort }: typeof SchedulesPageModel.Type,
    { schedules, today: day }: ScheduleOverview,
  ) => {
    const { book } = h.reads;
    const scope = scopeAt(h.props.route);
    const narrowed = query.trim() !== "" || facetCount(filters) > 0;

    const shown = sortSchedules(
      schedules.filter((row) => passesFilters(row, filters, day) && matchesSearch(row, query)),
      sort,
    );

    const rowOf = (row: ScheduleActivity) =>
      ScheduleRow(h, {
        book,
        row,
        scope,
        today: day,
        onEdit: editing(row),
        onDelete: SchedulesPageMessage.RequestedDialog({
          request: ScheduleRequestSchema.Deleting({ schedule: row }),
        }),
        onAction: (action) => SchedulesPageMessage.RequestedAction({ id: row.id, action }),
      });

    return h.div.class("contents").children(
      FilterBar(h, {
        testId: "schedule-filters",
        search: "Search schedules",
        query,
        onQuery: (text) => SchedulesPageMessage.UpdatedQuery({ query: text }),
        shown: shown.length,
        total: schedules.length,
        filters: [
          Facets(h, {
            props: { groups: scheduleFilterGroups(schedules, day), value: filters },
            onEmit: {
              Changed: ({ value }) => SchedulesPageMessage.ChangedFilters({ filters: value }),
            },
          }),
        ],
        head: SchedulesHeader(h, {
          sort,
          onSort: (key) => SchedulesPageMessage.ClickedSort({ key }),
        }),
      }),
      sort.key === "urgency"
        ? groupByUrgency(shown).map((group) =>
            h.div.key(group.status).children(
              UrgencyHeading(h, {
                label: group.label,
                count: group.rows.length,
                sum: netLabel(group, (amount) => money(book, amount)),
              }),
              group.rows.map(rowOf),
            ),
          )
        : shown.map(rowOf),
      shown.length === 0 ? TableEmpty(h, emptyText(narrowed, schedules.length, scope)) : null,
    );
  },
);

const footnote = SchedulesPageDefinition.fragment(
  (h, text: string, label: string, onClick: typeof SchedulesPageMessage.Type) =>
    h.div
      .class("flex items-center justify-center gap-3 p-4 text-xs text-muted-foreground")
      .children(text, Button(h, { variant: "outline" }).on("click", onClick).children(label)),
);

const content = SchedulesPageDefinition.fragment(
  (h, model: typeof SchedulesPageModel.Type, overview: ScheduleOverview) => {
    const { noAccount, schedules } = overview;
    const scope = scopeAt(h.props.route);
    const dismissed = AsyncResult.getOrElse(h.queries.dismissed, () => null);

    const found = dismissed === null ? [] : AsyncResult.getOrElse(h.queries.found, () => []);
    const candidates = newCandidates(found, schedules, dismissed ?? []);
    const hidden = found.filter((each) => dismissed?.includes(foundKey(each)) === true).length;
    const grouped = scope === "budgeted" || scope === "offbudget";

    return h.div.class("contents").children(
      AttentionAlerts(h, {
        items: attentionItems(schedules, overview.today),
        isActive: ({ filters }) => sameFilters(model.filters, filters),
        onChoose: ({ filters }) => SchedulesPageMessage.ClickedCheck({ filters }),
      }),
      candidates.length === 0
        ? null
        : PageAlert(h, {
            key: "found",
            variant: "info",
            title: `${candidates.length} repeating ${candidates.length === 1 ? "transaction has" : "transactions have"} no schedule`,
            action: Button(h, { variant: "ghost" })
              .on("click", SchedulesPageMessage.ClickedReview())
              .children("Review"),
          }),
      ScopeNote(h, {
        props: {
          scope,
          text: grouped
            ? "Schedules that post to open {where}."
            : "Schedules that post to {where}.",
        },
      }),
      list(h, model, overview),
      scope === "all" || noAccount === 0
        ? null
        : footnote(
            h,
            noAccount === 1
              ? "1 schedule has no account, so only All accounts shows it."
              : `${noAccount} schedules have no account, so only All accounts shows them.`,
            "Show all accounts",
            SchedulesPageMessage.ClickedAllAccounts(),
          ),
      candidates.length === 0 && hidden > 0
        ? footnote(
            h,
            hidden === 1
              ? "1 repeating transaction is hidden on this computer."
              : `${hidden} repeating transactions are hidden on this computer.`,
            "Show them",
            SchedulesPageMessage.ClickedRestore(),
          )
        : null,
      FoundDialog(h, {
        book: h.reads.book,
        open: model.reviewing,
        found: candidates,
        hidden,
        onClose: SchedulesPageMessage.ClosedReview(),
        onPick: (each) => SchedulesPageMessage.PickedFound({ found: each }),
        onHide: (each) => SchedulesPageMessage.HidFound({ key: foundKey(each) }),
        onRestore: SchedulesPageMessage.ClickedRestore(),
      }),
    );
  },
);

export const SchedulesPageNoDeps = SchedulesPageDefinition.make({
  init: () => ({ sort: DEFAULT_SORT, query: "", filters: {}, reviewing: false }),
  onPropsChange: ({ route }, previous) =>
    scopeAt(route) === scopeAt(previous.route) ? undefined : SchedulesPageMessage.ChangedScope(),
  update: ($, message) => {
    const { book } = $.reads;

    const hide = (keys: readonly string[]) => $.run(SaveDismissed.make({ book: book.id, keys }));

    return SchedulesPageMessage.match(message, {
      RequestedPane: ({ request }) => $.send(Pane, schedulePane.open(request)),
      RequestedDialog: ({ request }) => $.send(Pane, schedulePane.openDialog(request)),
      ChangedScope: () => $.evolve({ filters: (filters) => withFacet(filters, "account", []) }),
      ClickedSort: ({ key }) =>
        $.evolve({ sort: (sort) => nextSort(sort, key, DESCENDING_FIRST, DEFAULT_SORT) }),
      UpdatedQuery: ({ query }) => $.evolve({ query }),
      ChangedFilters: ({ filters }) => $.evolve({ filters }),
      ClickedCheck: ({ filters }) =>
        $.evolve({ query: "", filters: sameFilters($.model.filters, filters) ? {} : filters }),
      ClickedReview: () => $.evolve({ reviewing: true }),
      ClosedReview: () => $.evolve({ reviewing: false }),
      PickedFound: ({ found }) =>
        $.evolve({ reviewing: false }).send(
          Pane,
          schedulePane.open(ScheduleRequestSchema.Creating({ draft: draftOf(found) })),
        ),
      HidFound: ({ key }) => hide([...AsyncResult.getOrElse($.queries.dismissed, () => []), key]),
      ClickedRestore: () => hide([]),
      ClickedAllAccounts: () => $.run(goToRoute(rescoped($.props.route, "all"))),
      RequestedAction: ({ action, id }) => {
        const params = { book: book.id, id };

        return {
          post: () =>
            $.run(PostSchedule.make({ params, payload: {} }).pipe(Command.match(reported))),
          postToday: () =>
            $.run(
              PostSchedule.make({ params, payload: { today: true } }).pipe(Command.match(reported)),
            ),
          skip: () => $.run(SkipScheduleDate.make({ params }).pipe(Command.match(reported))),
          complete: () => $.run(CompleteSchedule.make({ params }).pipe(Command.match(reported))),
          restore: () => $.run(RestoreSchedule.make({ params }).pipe(Command.match(reported))),
        }[action]();
      },
      FailedAction: (problem) => $.run(notifyFailure(problem)),
    });
  },
  view: (h, model) => {
    const { overview } = h.queries;
    const { opened } = h.reads.pane;
    const account = scopedAccount(scopeAt(h.props.route));
    const request = schedulePane.shown(h.reads.pane);

    const editor = (schedule: ScheduleActivity | null, draft: ScheduleDraft) =>
      ScheduleEditor(h, {
        key: `editor:${opened}`,
        props: {
          schedule: schedule?.id ?? null,
          opened: openedFields({
            schedule,
            draft,
            today: today(),
            format: (amount) => money(h.reads.book, amount),
          }),
        },
      });

    return Page(h, {
      title: "Schedules",
      width: "window",
      actions: Button(h, { variant: "ghost", disabled: !isLoaded(overview) })
        .on(
          "click",
          SchedulesPageMessage.RequestedPane({
            request: ScheduleRequestSchema.Creating({ draft: account === null ? {} : { account } }),
          }),
        )
        .children(Icon(h, Plus), "New schedule"),
      children: [
        QueryBody(h, overview, (data) => content(h, model, data)),
        request === null
          ? null
          : ScheduleRequestSchema.match(request, {
              Creating: ({ draft }) => editor(null, draft),
              Editing: ({ schedule }) => editor(schedule, {}),
              Deleting: ({ schedule }) =>
                DeleteSchedule(h, { key: `delete:${opened}`, props: { schedule } }),
            }),
      ],
    });
  },
});

const schedulesLayer = Layer.mergeAll(
  CompleteSchedule.layer,
  CreateSchedule.layer,
  DeleteScheduleCommand.layer,
  DismissedKeys.layer,
  FindSchedules.layer,
  ListCategories.layer,
  PostSchedule.layer,
  PreviewRecurrence.layer,
  RestoreSchedule.layer,
  SaveDismissed.layer,
  ScheduleActivityQuery.layer,
  SkipScheduleDate.layer,
  UpdateSchedule.layer,
).pipe(Layer.provide(Dismissed.layerBrowser));

export const SchedulesPage = SchedulesPageNoDeps.pipe(Component.provide(schedulesLayer));
