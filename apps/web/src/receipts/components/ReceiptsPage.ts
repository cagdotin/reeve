import { today } from "@reeve/contract/rules";
import type { ReceiptOverview } from "@reeve/contract/catalog";
import { AsyncResult } from "effect/reactivity";
import { Command } from "effect/ui";
import { HtmlSubscription } from "effect/ui/html";
import { Button } from "@reeve/ui/button";
import { Icon } from "@reeve/ui/icon";
import { Plus } from "@reeve/ui/icons";
import { ChoiceSelect } from "@reeve/ui/select";
import { writeTo } from "#api/book-data";
import { whenDone } from "#api/operation";
import { AutoMatch } from "#api/operations";
import { Facets } from "#components/Facets";
import { FacetSelect } from "#components/FacetSelect";
import { ALL_TIME, CUSTOM_RANGE, RANGE_PRESETS, rangeItems } from "#components/insights";
import { plural } from "#components/plural";
import { DateSpan } from "#components/selection";
import { FilterBar, FilterChip } from "#components/table";
import { onKey } from "#keys/keys";
import { Pane } from "#pane/components/Pane";
import { replaceWith, whileAsked } from "#navigation";
import { AppRoute } from "#routes";
import { FailureNote, isLoaded, Page, QueryBody } from "#shell/components/Page";
import { Notify } from "#toasts/services/Notify";
import { summaryTarget } from "../deletion.ts";
import {
  categoryName,
  customFrom,
  emptyTable,
  focusName,
  inCustomRange,
  inRange,
  MISSING_GROUP,
  monthLabel,
  narrowBy,
  OPENING,
  PAGE_SIZE,
  searchesPastRange,
  sortBy,
  storeGroup,
  storesOf,
  toggleCategory,
  toggleMonth,
  toggleStage,
  toggleStore,
  toggleUnfinished,
} from "../list.ts";
import type { ReceiptList } from "../list.ts";
import { receiptPane, ReceiptRequestSchema } from "../request.ts";
import { listFrom, receiptsAt } from "../search.ts";
import { DeleteReceiptDialog } from "./DeleteReceipt.ts";
import { NewReceipt } from "./NewReceipt.ts";
import { ReceiptInsights } from "./receipt-insights.ts";
import { ReceiptsPageDefinition, ReceiptsPageMessage } from "./receipts-page.ts";
import { ReceiptRow, ReceiptsHeader } from "./receipts-table.ts";

const rangeAt = ({ custom, months }: ReceiptList) => {
  if (custom !== null) {
    return CUSTOM_RANGE;
  }
  return months === null ? ALL_TIME : String(months);
};

const Range = ReceiptsPageDefinition.fragment((h, list: ReceiptList) =>
  h.div.class("contents").children(
    list.custom === null
      ? null
      : DateSpan(h, {
          dates: list.custom,
          onDates: (dates) => ReceiptsPageMessage.ChangedDates(dates),
        }),
    ChoiceSelect(h, {
      key: "range",
      label: "Date range",
      class: "w-auto min-w-28",
      items: [
        ...rangeItems(RANGE_PRESETS, list.months),
        { value: CUSTOM_RANGE, label: "Custom dates" },
      ],
      value: rangeAt(list),
      onPick: (value) => ReceiptsPageMessage.PickedRange({ value }),
    }),
  ),
);

const Bar = ReceiptsPageDefinition.fragment(
  (h, list: ReceiptList, overview: ReceiptOverview, counts: { shown: number; total: number }) => {
    const { category, filters, focus, month, query, sort } = list;
    const named = (id: string) =>
      categoryName(
        id,
        AsyncResult.getOrElse(h.queries.categories, () => []),
      );
    return FilterBar(h, {
      testId: "receipt-filters",
      search: "Search lines, notes, stores",
      query,
      onQuery: (text) => ReceiptsPageMessage.UpdatedQuery({ query: text }),
      ...counts,
      filters: [
        FacetSelect(h, {
          props: {
            group: storeGroup(
              overview.storeChoices,
              overview.stores.some(({ id }) => id === null),
            ),
            value: storesOf(list),
          },
          onEmit: {
            Changed: ({ values }) =>
              ReceiptsPageMessage.ChangedFilters({ filters: { ...filters, store: values } }),
          },
        }),
        Facets(h, {
          props: { groups: [MISSING_GROUP], value: filters },
          onEmit: {
            Changed: ({ value }) => ReceiptsPageMessage.ChangedFilters({ filters: value }),
          },
        }),
        focus === null
          ? null
          : FilterChip(h, {
              label: focusName(focus),
              clearLabel: `Stop showing ${focusName(focus).toLowerCase()}`,
              onClear: ReceiptsPageMessage.ClearedFocus(),
            }),
        category === null
          ? null
          : FilterChip(h, {
              label: named(category),
              clearLabel: `Stop showing ${named(category)}`,
              onClear: ReceiptsPageMessage.ClearedCategory(),
            }),
        month === null
          ? null
          : FilterChip(h, {
              label: monthLabel(month),
              clearLabel: "Stop showing one month",
              onClear: ReceiptsPageMessage.ClearedMonth(),
            }),
        searchesPastRange(list)
          ? h.span.class("text-xs text-muted-foreground").children("Searching all time")
          : null,
      ],
      range: Range(h, list),
      head: ReceiptsHeader(h, {
        sort,
        onSort: (key) => ReceiptsPageMessage.ClickedSort({ key }),
      }),
    });
  },
);

const Rows = ReceiptsPageDefinition.fragment((h, list: ReceiptList, overview: ReceiptOverview) => {
  const { receipts: result } = h.queries;
  const { receipts, total } = AsyncResult.getOrElse(result, () => ({ receipts: [], total: 0 }));
  const empty = emptyTable(list, overview.total > 0);
  const left = total - receipts.length;
  return h.div.class("contents").children(
    FailureNote(h, result),
    Bar(h, list, overview, { shown: receipts.length, total }),
    receipts.map((receipt) =>
      ReceiptRow(h, {
        book: h.reads.book,
        receipt,
        onDelete: ReceiptsPageMessage.RequestedDelete({ receipt }),
        onStore: ReceiptsPageMessage.ClickedStore({ store: receipt.payeeId }),
      }),
    ),
    isLoaded(result) && receipts.length === 0
      ? h.p
          .class("p-10 text-center text-sm text-muted-foreground")
          .children(
            empty.text,
            empty.offerAllTime
              ? Button(h, { variant: "outline", class: "ms-2" })
                  .on("click", ReceiptsPageMessage.ClickedAllTime())
                  .children("Show all time")
              : null,
          )
      : null,
    left > 0
      ? h.div.class("flex items-center justify-center gap-3 p-4").children(
          h.span
            .class("text-xs text-muted-foreground tabular-nums")
            .children(`${receipts.length} of ${total}`),
          Button(h, { variant: "outline", loading: result.waiting })
            .on("click", ReceiptsPageMessage.ClickedMore())
            .children(`Load ${Math.min(PAGE_SIZE, left)} more`),
        )
      : null,
  );
});

const OPENED = {
  query: "",
  sort: OPENING.sort,
  limit: PAGE_SIZE,
  steering: false,
  byMonth: false,
  deleting: null,
};

const handles = ReceiptsPageDefinition.update(($) => $.model);

type Step = Parameters<typeof handles>[0];

const openNew = ($: Step) => $.send(Pane, receiptPane.open(ReceiptRequestSchema.Creating()));

const show = ($: Step, next: ReceiptList) => {
  const { limit, query, sort } = next;
  const route = receiptsAt(next);
  const moves = AppRoute.print(route) !== AppRoute.print($.props.route);
  const shown = $.evolve({ limit, query, sort, steering: moves });
  return moves ? shown.run(replaceWith(route)) : shown;
};

export const ReceiptsPage = ReceiptsPageDefinition.make({
  init: () => OPENED,
  onPropsChange: ({ route }, previous) =>
    AppRoute.print(route) === AppRoute.print(previous.route)
      ? undefined
      : ReceiptsPageMessage.ChangedAddress(),
  subscriptions: ({ props: { route } }) => [
    ...whileAsked(route.search.new !== undefined, ReceiptsPageMessage.AskedNew()),
    HtmlSubscription.keySequences(onKey("addTransaction", ReceiptsPageMessage.RequestedNew())),
  ],
  update: ($, message) => {
    const list = listFrom($.props.route.search, $.model);
    return ReceiptsPageMessage.match(message, {
      RequestedNew: () => openNew($),
      AskedNew: () => {
        const { new: _asked, ...search } = $.props.route.search;
        return openNew($).run(replaceWith(AppRoute.Receipts({ search })));
      },
      ChangedAddress: () =>
        $.model.steering
          ? $.evolve({ steering: false })
          : $.evolve({ query: "", limit: PAGE_SIZE }),
      RequestedDelete: ({ receipt }) => $.evolve({ deleting: summaryTarget(receipt) }),
      ClosedDelete: () => $.evolve({ deleting: null }),
      UpdatedQuery: ({ query }) => show($, narrowBy(list, { query })),
      ChangedFilters: ({ filters }) => show($, narrowBy(list, { filters })),
      PickedRange: ({ value }) =>
        show(
          $,
          value === CUSTOM_RANGE
            ? customFrom(list, today())
            : inRange(list, value === ALL_TIME ? null : Number(value)),
        ),
      ChangedDates: ({ from, to }) => show($, inCustomRange(list, { from, to })),
      ClickedSort: ({ key }) => show($, sortBy(list, key)),
      ClickedStage: ({ stage }) => show($, toggleStage(list, stage)),
      ClickedUnfinished: () => show($, toggleUnfinished(list)),
      ClickedStore: ({ store }) => show($, toggleStore(list, store)),
      ClickedCategory: ({ category }) => show($, toggleCategory(list, category)),
      ClickedMonth: ({ month }) => show($, toggleMonth(list, month)),
      ClearedFocus: () => show($, narrowBy(list, { focus: null })),
      ClearedCategory: () => show($, narrowBy(list, { category: null })),
      ClearedMonth: () => show($, narrowBy(list, { month: null })),
      ClickedAllTime: () => show($, inRange(list, null)),
      ClickedMore: () => show($, { ...list, limit: list.limit + PAGE_SIZE }),
      ToggledMonths: ({ byMonth }) => $.evolve({ byMonth }),
      ClickedAutoMatch: () =>
        $.run(
          AutoMatch.make(writeTo($.reads.book, {})).pipe(
            Command.map(
              whenDone(({ ambiguous, linked, unmatched }) =>
                ReceiptsPageMessage.SucceededAutoMatch({
                  linked: linked.length,
                  ambiguous: ambiguous.length,
                  unmatched: unmatched.length,
                }),
              ),
            ),
          ),
        ),
      SucceededAutoMatch: ({ ambiguous, linked, unmatched }) =>
        $.run(
          Notify.make({
            type: linked > 0 ? "success" : "info",
            title: `Linked ${plural(linked, "receipt")}`,
            description: `${ambiguous} ambiguous, ${unmatched} without a sure match`,
          }),
        ),
    });
  },
  view: (h, model) => {
    const { byMonth, deleting } = model;
    const { overview } = h.queries;
    const list = listFrom(h.props.route.search, model);
    const request = receiptPane.shown(h.reads.pane);
    return Page(h, {
      title: "Receipts",
      actions: Button(h, { variant: "ghost", disabled: !isLoaded(overview) })
        .on("click", ReceiptsPageMessage.RequestedNew())
        .children(Icon(h, Plus), "New receipt"),
      children: [
        QueryBody(h, overview, (value) =>
          h.div
            .class("contents")
            .children(
              value.total > 0 ? ReceiptInsights(h, { overview: value, list, byMonth }) : null,
              Rows(h, list, value),
            ),
        ),
        request === null
          ? null
          : NewReceipt(h, { key: `new:${h.reads.pane.opened}`, props: { source: null } }),
        deleting === null
          ? null
          : DeleteReceiptDialog(h, {
              props: { target: deleting },
              onEmit: {
                Closed: () => ReceiptsPageMessage.ClosedDelete(),
                Deleted: () => ReceiptsPageMessage.ClosedDelete(),
              },
            }),
      ],
    });
  },
});
