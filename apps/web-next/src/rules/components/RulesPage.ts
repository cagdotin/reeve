import { RuleActivity } from "@reeve/contract/catalog";
import type { RuleOverview } from "@reeve/contract/catalog";
import { today } from "@reeve/contract/rules";
import { Layer, Schema } from "effect";
import { Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { Icon } from "@reeve/ui-next/icon";
import { Plus, Trash2 } from "@reeve/ui-next/icons";
import { ScopeNote } from "#accounts/components/ScopeNote";
import { scopeAt, scopedAccount, scopeInput } from "#accounts/scope";
import { inBook } from "#api/book-data";
import { OpenBook } from "#books/components/OpenBook";
import { money } from "#books/format";
import { chosen, facetCount, FacetValueSchema, withFacet } from "#components/facet-values";
import { Facets } from "#components/Facets";
import { FacetSelect } from "#components/FacetSelect";
import { nextSort, rangeStart } from "#components/insights";
import { RangeChoice } from "#components/RangeChoice";
import { FilterBar, TableEmpty } from "#components/table";
import { Pane } from "#pane/components/Pane";
import { AppRoute } from "#routes";
import { isLoaded, Page, QueryBody } from "#shell/components/Page";
import { Notify } from "#toasts/services/Notify";
import { choicesOf } from "../choices.ts";
import { draftForAccount, draftForPayee, duplicateDraft } from "../draft.ts";
import { ruleEditorLayer } from "../layers.ts";
import { namesOf } from "../names.ts";
import { RuleActivity as RuleActivityQuery } from "../queries/RuleActivity.ts";
import { SuggestAccountRules } from "../queries/SuggestAccountRules.ts";
import { recordQueries, recordsOf } from "../record-queries.ts";
import { rulePane, RuleRequestSchema } from "../request.ts";
import {
  DEFAULT_MONTHS,
  DEFAULT_SORT,
  DESCENDING_FIRST,
  inStage,
  isIdle,
  matchesRuleSearch,
  passesRuleFilters,
  ruleFilterGroups,
  RuleSortKeySchema,
  sortRules,
} from "../rules.ts";
import { ruleSentence } from "../sentence.ts";
import { AcceptAccountSuggestion } from "../services/AcceptAccountSuggestion.ts";
import { DeleteRules as DeleteRulesCommand } from "../services/DeleteRules.ts";
import { DismissAccountSuggestion } from "../services/DismissAccountSuggestion.ts";
import { AccountSuggestions } from "./AccountSuggestions.ts";
import { DeleteRules } from "./DeleteRules.ts";
import { RuleAlerts } from "./rule-alerts.ts";
import { RuleEditor } from "./RuleEditor.ts";
import { RuleMatches } from "./RuleMatches.ts";
import { RuleRow, RulesHeader, StageHeading } from "./rules-table.ts";

const ListingSchema = Schema.NullOr(Schema.Literals(["all", "uncategorized"]));

const RulesPageModel = Schema.Struct({
  months: Schema.NullOr(Schema.Finite),
  sort: Schema.Struct({ key: RuleSortKeySchema, descending: Schema.Boolean }),
  query: Schema.String,
  filters: FacetValueSchema,
  chosen: Schema.Array(Schema.String),
  unfolded: Schema.Boolean,
  listing: ListingSchema,
  deleting: Schema.Struct({ rules: Schema.Array(RuleActivity), open: Schema.Boolean }),
});

export const RulesPageMessage = UiSchema.TaggedEnum({
  RequestedPane: { request: RuleRequestSchema },
  PickedPayee: { payee: Schema.String, category: Schema.NullOr(Schema.String) },
  PickedRange: { months: Schema.NullOr(Schema.Finite) },
  ClickedSort: { key: RuleSortKeySchema },
  UpdatedQuery: { query: Schema.String },
  ChangedFilters: { filters: FacetValueSchema },
  ChangedListing: { listing: ListingSchema },
  ToggledRule: { id: Schema.String },
  ToggledAll: { ids: Schema.Array(Schema.String) },
  ClickedUnfold: {},
  RequestedDelete: { rules: Schema.Array(RuleActivity) },
  ClosedDelete: {},
  DeletedRules: { count: Schema.Int },
});

const sinceOf = (months: number | null) =>
  months === null ? undefined : rangeStart(today(), months);

const editing = (rule: Parameters<typeof RuleRequestSchema.Editing>[0]["rule"]) =>
  RulesPageMessage.RequestedPane({ request: RuleRequestSchema.Editing({ rule }) });

export const RulesPageDefinition = Html.component({
  name: "RulesPage",
  props: Schema.Struct({ route: AppRoute.subset(["Rules"]) }),
  model: RulesPageModel,
  message: RulesPageMessage,
  reads: { book: OpenBook, pane: Pane },
  queries: {
    ...recordQueries,
    overview: {
      query: RuleActivityQuery,
      args: ({ model, props, reads }) => {
        const scope = scopeInput(scopeAt(props.route));
        const since = sinceOf(model.months);

        return inBook(reads.book, since === undefined ? scope : { ...scope, since });
      },
    },
  },
});

const rows = RulesPageDefinition.fragment(
  (h, model: typeof RulesPageModel.Type, overview: RuleOverview) => {
    const { book } = h.reads;
    const scope = scopeAt(h.props.route);
    const records = recordsOf(h.queries);
    const names = namesOf(records);
    const format = (amount: number) => money(book, amount);
    const months = overview.months.map(({ month }) => month);
    const narrowed = model.query.trim() !== "" || facetCount(model.filters) > 0;
    const folding = scope !== "all" && !narrowed && !model.unfolded;
    const listed = folding ? overview.rules.filter((rule) => !isIdle(rule)) : overview.rules;
    const folded = overview.rules.length - listed.length;

    const shown = sortRules(
      listed.filter(
        (rule) =>
          passesRuleFilters(rule, model.filters) &&
          matchesRuleSearch(ruleSentence(rule, names, format), model.query),
      ),
      model.sort,
      names,
      format,
    );

    const selected = shown.filter(({ id }) => model.chosen.includes(id));
    const groups = ruleFilterGroups(listed, choicesOf(records), names);
    const payeeGroup = groups.find(({ id }) => id === "payee");

    return h.div.class("contents").children(
      RuleAlerts(h, {
        book,
        overview,
        filters: model.filters,
        listing: model.listing,
        onFilters: (filters) => RulesPageMessage.ChangedFilters({ filters }),
        onListing: (listing) => RulesPageMessage.ChangedListing({ listing }),
        onPayee: (payee, category) => RulesPageMessage.PickedPayee({ payee, category }),
      }),
      AccountSuggestions(h, {}),
      ScopeNote(h, {
        props: {
          scope,
          text: "Rules that can act on {where}, by their account conditions. A globe marks a rule for every account: editing any rule changes what it does everywhere it applies.",
        },
      }),
      FilterBar(h, {
        testId: "rule-filters",
        search: "Search rules",
        query: model.query,
        onQuery: (query) => RulesPageMessage.UpdatedQuery({ query }),
        shown: shown.length,
        total: listed.length,
        filters: [
          payeeGroup === undefined
            ? null
            : FacetSelect(h, {
                props: { group: payeeGroup, value: chosen(model.filters, "payee") ?? [] },
                onEmit: {
                  Changed: ({ values }) =>
                    RulesPageMessage.ChangedFilters({
                      filters: withFacet(model.filters, "payee", values),
                    }),
                },
              }),
          Facets(h, {
            props: {
              groups: groups.filter((group) => group !== payeeGroup),
              value: model.filters,
            },
            onEmit: {
              Changed: ({ value }) => RulesPageMessage.ChangedFilters({ filters: value }),
            },
          }),
          selected.length === 0
            ? null
            : h.span
                .class("ms-2 text-[13px] text-muted-foreground")
                .children(`${selected.length} selected`),
          selected.length === 0
            ? null
            : Button(h, { variant: "ghost", class: "text-destructive-foreground" })
                .on("click", RulesPageMessage.RequestedDelete({ rules: selected }))
                .children(Icon(h, Trash2), "Delete…"),
        ],
        range: RangeChoice(h, {
          props: { months: model.months },
          onEmit: {
            Picked: ({ months: picked }) => RulesPageMessage.PickedRange({ months: picked }),
          },
        }),
        head: RulesHeader(h, {
          sort: model.sort,
          onSort: (key) => RulesPageMessage.ClickedSort({ key }),
          allSelected: shown.length > 0 && selected.length === shown.length,
          someSelected: selected.length > 0,
          onSelectAll: (all) =>
            RulesPageMessage.ToggledAll({ ids: all ? shown.map(({ id }) => id) : [] }),
        }),
      }),
      shown.flatMap((rule, index) => [
        model.sort.key === "run" && shown[index - 1]?.stage !== rule.stage
          ? StageHeading(h, { stage: rule.stage, count: inStage(shown, rule.stage).length })
          : null,
        RuleRow(h, {
          book,
          rule,
          scope,
          months,
          names,
          since: sinceOf(model.months),
          selected: model.chosen.includes(rule.id),
          onSelect: RulesPageMessage.ToggledRule({ id: rule.id }),
          onEdit: editing(rule),
          onDuplicate: editing(duplicateDraft(rule)),
          onMatches: RulesPageMessage.RequestedPane({
            request: RuleRequestSchema.Matching({ rule }),
          }),
          onDelete: RulesPageMessage.RequestedDelete({ rules: [rule] }),
        }),
      ]),
      folded === 0
        ? null
        : h.div
            .class("flex items-center justify-center gap-3 p-4 text-xs text-muted-foreground")
            .children(
              folded === 1
                ? "1 rule for every account has matched nothing here."
                : `${folded} rules for every account have matched nothing here.`,
              Button(h, { variant: "outline" })
                .on("click", RulesPageMessage.ClickedUnfold())
                .children("Show them"),
            ),
      shown.length === 0 && folded === 0
        ? TableEmpty(
            h,
            narrowed
              ? "No rule matches."
              : "No rules yet. Rules categorize, rename and edit transactions as they arrive, and reeve learns a payee's category as you categorize.",
          )
        : null,
    );
  },
);

export const RulesPageNoDeps = RulesPageDefinition.make({
  init: ($) => {
    const { payee } = $.props.route.search;

    return {
      months: DEFAULT_MONTHS,
      sort: DEFAULT_SORT,
      query: "",
      filters: payee === undefined ? {} : { payee },
      chosen: [],
      unfolded: false,
      listing: null,
      deleting: { rules: [], open: false },
    };
  },
  update: {
    RequestedPane: ($, { request }) => $.send(Pane, rulePane.open(request)),
    PickedPayee: ($, { category, payee }) =>
      $.evolve({ listing: null }).send(
        Pane,
        rulePane.open(RuleRequestSchema.Editing({ rule: draftForPayee(payee, category) })),
      ),
    PickedRange: ($, { months }) => $.evolve({ months }),
    ClickedSort: ($, { key }) =>
      $.evolve({ sort: (sort) => nextSort(sort, key, DESCENDING_FIRST) }),
    UpdatedQuery: ($, { query }) => $.evolve({ query }),
    ChangedFilters: ($, { filters }) => $.evolve({ filters }),
    ChangedListing: ($, { listing }) => $.evolve({ listing }),
    ToggledRule: ($, { id }) =>
      $.evolve({
        chosen: (ids) => (ids.includes(id) ? ids.filter((each) => each !== id) : [...ids, id]),
      }),
    ToggledAll: ($, { ids }) => $.evolve({ chosen: ids }),
    ClickedUnfold: ($) => $.evolve({ unfolded: true }),
    RequestedDelete: ($, { rules }) => $.evolve({ deleting: { rules, open: true } }),
    ClosedDelete: ($) => $.evolve({ deleting: ({ rules }) => ({ rules, open: false }) }),
    DeletedRules: ($, { count }) =>
      $.evolve({ chosen: [], deleting: ({ rules }) => ({ rules, open: false }) }).run(
        Notify.make({
          type: "success",
          title: `Deleted ${count} ${count === 1 ? "rule" : "rules"}`,
        }),
      ),
  },
  view: (h, model) => {
    const { overview } = h.queries;
    const scope = scopeAt(h.props.route);
    const account = scopedAccount(scope);
    const request = rulePane.shown(h.reads.pane);
    const { opened } = h.reads.pane;

    return Page(h, {
      title: "Rules",
      width: "window",
      actions: Button(h, { variant: "ghost", disabled: !isLoaded(overview) })
        .on("click", editing(account === null ? {} : draftForAccount(account)))
        .children(Icon(h, Plus), "New rule"),
      children: [
        QueryBody(h, overview, (data) => rows(h, model, data)),
        request === null
          ? null
          : RuleRequestSchema.match(request, {
              Editing: ({ rule }) =>
                RuleEditor(h, { key: `edit:${opened}`, props: { rule, scope } }),
              Matching: ({ rule }) =>
                RuleMatches(h, { key: `matches:${opened}`, props: { rule, scope } }),
            }),
        DeleteRules(h, {
          props: { rules: model.deleting.rules, open: model.deleting.open },
          onEmit: {
            Closed: () => RulesPageMessage.ClosedDelete(),
            Deleted: ({ count }) => RulesPageMessage.DeletedRules({ count }),
          },
        }),
      ],
    });
  },
});

const rulesLayer = Layer.mergeAll(
  AcceptAccountSuggestion.layer,
  DeleteRulesCommand.layer,
  DismissAccountSuggestion.layer,
  RuleActivityQuery.layer,
  ruleEditorLayer,
  SuggestAccountRules.layer,
);

export const RulesPage = RulesPageNoDeps.pipe(Component.provide(rulesLayer));
