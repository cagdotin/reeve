import type { Payee } from "@reeve/contract";
import { PayeeActivity } from "@reeve/contract";
import { today } from "@reeve/contract/rules";
import { Layer, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { Icon } from "@reeve/ui-next/icon";
import { Merge, Plus, Trash2 } from "@reeve/ui-next/icons";
import { ScopeNote } from "#accounts/components/ScopeNote";
import { rescoped, scopeAt, scopeInput } from "#accounts/scope";
import { inBook } from "#api/book-data";
import { OpenBook } from "#books/components/OpenBook";
import { day } from "#books/format";
import { ListCategories } from "#categories/queries/ListCategories";
import { AttentionAlerts } from "#components/attention";
import { facetCount, FacetValueSchema, sameFilters } from "#components/facet-values";
import { Facets } from "#components/Facets";
import { nextSort, rangeStart } from "#components/insights";
import { RangeChoice } from "#components/RangeChoice";
import { FilterBar, TableEmpty } from "#components/table";
import { goToRoute } from "#navigation";
import { Pane } from "#pane/components/Pane";
import { AppRoute } from "#routes";
import { ListRules } from "#rules/queries/ListRules";
import { isLoaded, Page, QueryBody } from "#shell/components/Page";
import { notifyFailure } from "#toasts/services/Notify";
import {
  attentionItems,
  DEFAULT_MONTHS,
  DEFAULT_SORT,
  DESCENDING_FIRST,
  matchesSearch,
  passesFilters,
  payeeFilterGroups,
  sortPayees,
} from "../payees.ts";
import { ListPayees } from "../queries/ListPayees.ts";
import { PayeeActivity as PayeeActivityQuery } from "../queries/PayeeActivity.ts";
import { SuggestedMerges as SuggestedMergesQuery } from "../queries/SuggestedMerges.ts";
import { payeePane, PayeeRequestSchema } from "../request.ts";
import type { PayeeRequest } from "../request.ts";
import { CreatePayee } from "../services/CreatePayee.ts";
import { DeletePayees } from "../services/DeletePayees.ts";
import { KeepPayeesApart } from "../services/KeepPayeesApart.ts";
import { MergePayees } from "../services/MergePayees.ts";
import { UpdatePayee } from "../services/UpdatePayee.ts";
import { DeleteDialog } from "./DeleteDialog.ts";
import { MergeDialog } from "./MergeDialog.ts";
import { PayeeEditor } from "./PayeeEditor.ts";
import { PayeeRulePane } from "./PayeeRulePane.ts";
import { PayeeRow, PayeesHeader } from "./payees-table.ts";
import { SuggestedMerges } from "./SuggestedMerges.ts";

const SortKeySchema = Schema.Literals([
  "name",
  "category",
  "rules",
  "transactions",
  "spent",
  "last",
]);

const PayeesPageModel = Schema.Struct({
  months: Schema.NullOr(Schema.Finite),
  sort: Schema.Struct({ key: SortKeySchema, descending: Schema.Boolean }),
  query: Schema.String,
  filters: FacetValueSchema,
  chosen: Schema.Array(Schema.String),
});

export const PayeesPageMessage = UiSchema.TaggedEnum({
  RequestedPane: { request: PayeeRequestSchema },
  RequestedDialog: { request: PayeeRequestSchema },
  ClosedPane: {},
  PickedRange: { months: Schema.NullOr(Schema.Finite) },
  ClickedLoadMonth: {},
  ClickedSort: { key: SortKeySchema },
  UpdatedQuery: { query: Schema.String },
  ChangedFilters: { filters: FacetValueSchema },
  ClickedCheck: { filters: FacetValueSchema },
  ToggledPayee: { id: Schema.String },
  ClickedFavorite: { payee: PayeeActivity },
  ToggledLearn: { payee: Schema.String, learn: Schema.Boolean },
  FailedUpdatePayee: { message: Schema.String },
  CreatedPayee: { name: Schema.String },
});

const sinceOf = (months: number | null) =>
  months === null ? undefined : rangeStart(today(), months);

const reported = {
  onSuccess: () => Component.noop,
  onFailure: ({ message }: { readonly message: string }) =>
    PayeesPageMessage.FailedUpdatePayee({ message }),
};

const editing = (payee: PayeeActivity) =>
  PayeesPageMessage.RequestedPane({ request: PayeeRequestSchema.Editing({ payee }) });

export const PayeesPageDefinition = Html.component({
  name: "PayeesPage",
  props: Schema.Struct({ route: AppRoute.subset(["Payees"]) }),
  model: PayeesPageModel,
  message: PayeesPageMessage,
  reads: {
    book: OpenBook,
    pane: {
      provider: Pane,
      onChange: ({ request }) => (request === null ? PayeesPageMessage.ClosedPane() : undefined),
    },
  },
  queries: {
    overview: {
      query: PayeeActivityQuery,
      args: ({ model, props, reads }) => {
        const scope = scopeInput(scopeAt(props.route));
        const since = sinceOf(model.months);

        return inBook(reads.book, since === undefined ? scope : { ...scope, since });
      },
    },
    everyone: { query: ListPayees, args: ({ reads }) => ({ params: { book: reads.book.id } }) },
  },
});

const paneContent = PayeesPageDefinition.fragment(
  (h, request: PayeeRequest, everyone: readonly Payee[]) => {
    const { opened } = h.reads.pane;

    const onEmit = {
      Created: ({ name }: { readonly name: string }) => PayeesPageMessage.CreatedPayee({ name }),
    };

    return PayeeRequestSchema.match(request, {
      Creating: () =>
        PayeeEditor(h, { key: `new:${opened}`, props: { payee: null, everyone }, onEmit }),
      Editing: ({ payee }) => {
        const learnCategories =
          everyone.find(({ id }) => id === payee.id)?.learnCategories ?? payee.learnCategories;

        return PayeeEditor(h, {
          key: `${opened}:${learnCategories}`,
          props: { payee: { ...payee, learnCategories }, everyone },
          onEmit,
        });
      },
      WritingRule: ({ back, rule }) =>
        PayeeRulePane(h, { key: `rule:${opened}`, props: { back, rule } }),
      Merging: ({ payees }) =>
        MergeDialog(h, { key: `merge:${opened}`, props: { payees, everyone } }),
      Deleting: ({ payees }) =>
        DeleteDialog(h, { key: `delete:${opened}`, props: { payees, everyone } }),
    });
  },
);

export const PayeesPageNoDeps = PayeesPageDefinition.make({
  init: () => ({
    months: DEFAULT_MONTHS,
    sort: DEFAULT_SORT,
    query: "",
    filters: {},
    chosen: [],
  }),
  update: {
    RequestedPane: ($, { request }) => $.send(Pane, payeePane.open(request)),
    RequestedDialog: ($, { request }) => $.send(Pane, payeePane.openDialog(request)),
    ClosedPane: ($) => $.evolve({ chosen: [] }),
    PickedRange: ($, { months }) => $.evolve({ months }),
    ClickedLoadMonth: ($) =>
      $.evolve({ months: (months) => (months === null ? null : months + 1) }),
    ClickedSort: ($, { key }) =>
      $.evolve({ sort: (sort) => nextSort(sort, key, DESCENDING_FIRST) }),
    UpdatedQuery: ($, { query }) => $.evolve({ query }),
    ChangedFilters: ($, { filters }) => $.evolve({ filters }),
    ClickedCheck: ($, { filters }) =>
      sameFilters($.model.filters, filters)
        ? $.evolve({ query: "", filters: {} })
        : $.evolve({ query: "", filters, months: null }),
    ToggledPayee: ($, { id }) =>
      $.evolve({
        chosen: (ids) => (ids.includes(id) ? ids.filter((each) => each !== id) : [...ids, id]),
      }),
    ClickedFavorite: ($, { payee }) =>
      $.run(
        UpdatePayee.make({
          params: { book: $.reads.book.id, id: payee.id },
          payload: { favorite: !payee.favorite },
        }).pipe(Command.match(reported)),
      ),
    ToggledLearn: ($, { learn, payee }) =>
      $.run(
        UpdatePayee.make({
          params: { book: $.reads.book.id, id: payee },
          payload: { learnCategories: learn },
        }).pipe(Command.match(reported)),
      ),
    FailedUpdatePayee: ($, problem) => $.run(notifyFailure(problem)),
    CreatedPayee: ($, { name }) =>
      $.evolve({ months: null, filters: {}, query: name }).run(
        goToRoute(rescoped($.props.route, "all")),
      ),
  },
  view: (h, model) => {
    const { overview } = h.queries;
    const { book } = h.reads;
    const scope = scopeAt(h.props.route);
    const everyone = AsyncResult.getOrElse(h.queries.everyone, () => []);
    const request = payeePane.shown(h.reads.pane);
    const since = sinceOf(model.months);

    const emptyText = (total: number) => {
      if (model.query.trim() !== "" || facetCount(model.filters) > 0) {
        return "No payee in this range matches.";
      }

      if (total > 0) {
        return "No payee has a transaction in this range.";
      }

      return scope === "all"
        ? "Payees appear as you enter transactions."
        : "No payee has a transaction on these accounts.";
    };

    return Page(h, {
      title: "Payees",
      width: "window",
      actions: Button(h, { variant: "ghost", disabled: !isLoaded(overview) })
        .on("click", PayeesPageMessage.RequestedPane({ request: PayeeRequestSchema.Creating() }))
        .children(Icon(h, Plus), "New payee"),
      children: [
        QueryBody(h, overview, ({ attention, earliest, payees, total }) => {
          const shown = sortPayees(
            payees.filter(
              (row) => passesFilters(row, model.filters) && matchesSearch(row, model.query),
            ),
            model.sort,
          );

          const selected = shown.filter(({ id }) => model.chosen.includes(id));

          return h.div.class("contents").children(
            SuggestedMerges(h, { props: { scope, everyone } }),
            AttentionAlerts(h, {
              items: attentionItems(attention),
              isActive: ({ filters }) => sameFilters(model.filters, filters),
              onChoose: ({ filters }) => PayeesPageMessage.ClickedCheck({ filters }),
            }),
            ScopeNote(h, {
              props: {
                scope,
                text: "Payees with a transaction on {where}. A payee is shared by every account, so renaming, merging or deleting one changes it everywhere.",
              },
            }),
            FilterBar(h, {
              testId: "payee-filters",
              search: "Search payees",
              query: model.query,
              onQuery: (query) => PayeesPageMessage.UpdatedQuery({ query }),
              shown: shown.length,
              total,
              filters: [
                Facets(h, {
                  props: { groups: payeeFilterGroups(payees), value: model.filters },
                  onEmit: {
                    Changed: ({ value }) => PayeesPageMessage.ChangedFilters({ filters: value }),
                  },
                }),
                selected.length === 0
                  ? null
                  : h.span
                      .class("ms-2 text-[13px] text-muted-foreground")
                      .children(`${selected.length} selected`),
                selected.length < 2
                  ? null
                  : Button(h, { variant: "ghost" })
                      .on(
                        "click",
                        PayeesPageMessage.RequestedDialog({
                          request: PayeeRequestSchema.Merging({ payees: selected }),
                        }),
                      )
                      .children(Icon(h, Merge), "Merge…"),
                selected.length === 0
                  ? null
                  : Button(h, { variant: "ghost", class: "text-destructive-foreground" })
                      .on(
                        "click",
                        PayeesPageMessage.RequestedDialog({
                          request: PayeeRequestSchema.Deleting({ payees: selected }),
                        }),
                      )
                      .children(Icon(h, Trash2), "Delete…"),
              ],
              range: RangeChoice(h, {
                props: { months: model.months },
                onEmit: { Picked: ({ months }) => PayeesPageMessage.PickedRange({ months }) },
              }),
              head: PayeesHeader(h, {
                sort: model.sort,
                onSort: (key) => PayeesPageMessage.ClickedSort({ key }),
              }),
            }),
            shown.map((payee) =>
              PayeeRow(h, {
                book,
                payee,
                scope,
                selected: model.chosen.includes(payee.id),
                onSelect: PayeesPageMessage.ToggledPayee({ id: payee.id }),
                onEdit: editing(payee),
                onMerge: PayeesPageMessage.RequestedDialog({
                  request: PayeeRequestSchema.Merging({ payees: [payee] }),
                }),
                onDelete: PayeesPageMessage.RequestedDialog({
                  request: PayeeRequestSchema.Deleting({ payees: [payee] }),
                }),
                onFavorite: PayeesPageMessage.ClickedFavorite({ payee }),
                onLearn: (learn) => PayeesPageMessage.ToggledLearn({ payee: payee.id, learn }),
              }),
            ),
            shown.length === 0 ? TableEmpty(h, emptyText(total)) : null,
            since !== undefined && earliest !== null && earliest < since
              ? h.div
                  .class("flex items-center justify-center gap-3 p-4")
                  .children(
                    h.span
                      .class("text-xs text-muted-foreground")
                      .children(`Since ${day(book, since)}`),
                    Button(h, { variant: "outline", loading: overview.waiting })
                      .on("click", PayeesPageMessage.ClickedLoadMonth())
                      .children("Load one more month"),
                  )
              : null,
          );
        }),
        request === null ? null : paneContent(h, request, everyone),
      ],
    });
  },
});

const payeesLayer = Layer.mergeAll(
  CreatePayee.layer,
  DeletePayees.layer,
  KeepPayeesApart.layer,
  ListCategories.layer,
  ListPayees.layer,
  ListRules.layer,
  MergePayees.layer,
  PayeeActivityQuery.layer,
  SuggestedMergesQuery.layer,
  UpdatePayee.layer,
);

export const PayeesPage = PayeesPageNoDeps.pipe(Component.provide(payeesLayer));
