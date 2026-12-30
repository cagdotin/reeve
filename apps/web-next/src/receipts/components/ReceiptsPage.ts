import { today } from "@reeve/contract/rules";
import type { ReceiptOverview } from "@reeve/contract/catalog";
import { Layer, Option } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component } from "effect/ui";
import { HtmlSubscription } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { Icon } from "@reeve/ui-next/icon";
import { Plus } from "@reeve/ui-next/icons";
import { ChoiceSelect } from "@reeve/ui-next/select";
import { writeTo } from "#api/book-data";
import { describeFailure } from "#api/failure";
import { FacetSelect } from "#components/FacetSelect";
import { Facets } from "#components/Facets";
import { ALL_TIME, CUSTOM_RANGE, RANGE_PRESETS, rangeItems } from "#components/insights";
import { DateSpan } from "#components/selection";
import { FilterBar, FilterChip } from "#components/table";
import { onKey } from "#keys/keys";
import { ListPayees } from "#payees/queries/ListPayees";
import { isLoaded, Page, QueryBody } from "#shell/components/Page";
import { QueryFailure } from "#shell/components/QueryFailure";
import { Notify, notifyFailure } from "#toasts/services/Notify";
import { plural } from "#components/plural";
import { summaryTarget } from "../deletion.ts";
import {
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
  toggleCheck,
  toggleMonth,
  toggleStage,
  toggleStore,
  toggleUnfinished,
} from "../list.ts";
import type { ReceiptList } from "../list.ts";
import { ListReceipts } from "../queries/ListReceipts.ts";
import { ReceiptActivity } from "../queries/ReceiptActivity.ts";
import { AutoMatch } from "../services/AutoMatch.ts";
import { CreateReceipt } from "../services/CreateReceipt.ts";
import { DeleteReceipt } from "../services/DeleteReceipt.ts";
import { DeleteReceiptDialog } from "./DeleteReceipt.ts";
import { NewReceiptDialog } from "./NewReceipt.ts";
import { ReceiptInsights } from "./receipt-insights.ts";
import { ReceiptsPageDefinition, ReceiptsPageMessage, receiptsDialog } from "./receipts-page.ts";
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
      props: {
        label: "Date range",
        class: "w-auto min-w-28",
        items: [
          ...rangeItems(RANGE_PRESETS, list.months),
          { value: CUSTOM_RANGE, label: "Custom dates" },
        ],
        value: rangeAt(list),
      },
      onEmit: { Picked: ({ value }) => ReceiptsPageMessage.PickedRange({ value }) },
    }),
  ),
);

const Bar = ReceiptsPageDefinition.fragment(
  (h, list: ReceiptList, overview: ReceiptOverview, counts: { shown: number; total: number }) => {
    const { category, filters, focus, month, query, sort } = list;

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
              label: category.name,
              clearLabel: `Stop showing ${category.name}`,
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
  const failure = AsyncResult.isFailure(result) ? AsyncResult.error(result) : Option.none();

  return h.div.class("contents").children(
    Option.match(failure, {
      onNone: () => null,
      onSome: (problem) =>
        QueryFailure(h, {
          props: { failure: describeFailure(problem), kept: isLoaded(result) },
        }),
    }),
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

export const ReceiptsPageNoDeps = ReceiptsPageDefinition.make({
  init: () => ({ list: OPENING, byMonth: false, dialog: null }),
  subscriptions: () => [
    HtmlSubscription.keySequences(onKey("addTransaction", ReceiptsPageMessage.RequestedNew())),
  ],
  update: ($, message) => {
    const { list } = $.model;
    const show = (next: ReceiptList) => $.evolve({ list: next });

    return ReceiptsPageMessage.match(message, {
      RequestedNew: () => $.evolve({ dialog: receiptsDialog.Creating() }),
      RequestedDelete: ({ receipt }) =>
        $.evolve({ dialog: receiptsDialog.Deleting({ target: summaryTarget(receipt) }) }),
      ClosedDialog: () => $.evolve({ dialog: null }),
      UpdatedQuery: ({ query }) => show(narrowBy(list, { query })),
      ChangedFilters: ({ filters }) => show(narrowBy(list, { filters })),
      PickedRange: ({ value }) =>
        show(
          value === CUSTOM_RANGE
            ? customFrom(list, today())
            : inRange(list, value === ALL_TIME ? null : Number(value)),
        ),
      ChangedDates: ({ from, to }) => show(inCustomRange(list, { from, to })),
      ClickedSort: ({ key }) => show(sortBy(list, key)),
      ClickedStage: ({ stage }) => show(toggleStage(list, stage)),
      ClickedUnfinished: () => show(toggleUnfinished(list)),
      ClickedCheck: ({ check }) => show(toggleCheck(list, check)),
      ClickedStore: ({ store }) => show(toggleStore(list, store)),
      ClickedCategory: ({ category }) => show(toggleCategory(list, category)),
      ClickedMonth: ({ month }) => show(toggleMonth(list, month)),
      ClearedFocus: () => show(narrowBy(list, { focus: null })),
      ClearedCategory: () => show(narrowBy(list, { category: null })),
      ClearedMonth: () => show(narrowBy(list, { month: null })),
      ClickedAllTime: () => show(inRange(list, null)),
      ClickedMore: () => show({ ...list, limit: list.limit + PAGE_SIZE }),
      ToggledMonths: ({ byMonth }) => $.evolve({ byMonth }),
      ClickedAutoMatch: () =>
        $.run(
          AutoMatch.make(writeTo($.reads.book, {})).pipe(
            Command.match({
              onSuccess: ({ ambiguous, linked, unmatched }) =>
                ReceiptsPageMessage.SucceededAutoMatch({
                  linked: linked.length,
                  ambiguous: ambiguous.length,
                  unmatched: unmatched.length,
                }),
              onFailure: (problem) => ReceiptsPageMessage.FailedAutoMatch(describeFailure(problem)),
            }),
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
      FailedAutoMatch: (problem) => $.run(notifyFailure(problem)),
    });
  },
  view: (h, { byMonth, dialog, list }) => {
    const { overview } = h.queries;

    const Dialogs = () =>
      dialog === null
        ? null
        : receiptsDialog.match(dialog, {
            Creating: () =>
              NewReceiptDialog(h, {
                props: { source: null },
                onEmit: { Closed: () => ReceiptsPageMessage.ClosedDialog() },
              }),
            Deleting: ({ target }) =>
              DeleteReceiptDialog(h, {
                props: { target },
                onEmit: {
                  Closed: () => ReceiptsPageMessage.ClosedDialog(),
                  Deleted: () => ReceiptsPageMessage.ClosedDialog(),
                },
              }),
          });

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
        Dialogs(),
      ],
    });
  },
});

const receiptsLayer = Layer.mergeAll(
  AutoMatch.layer,
  CreateReceipt.layer,
  DeleteReceipt.layer,
  ListPayees.layer,
  ListReceipts.layer,
  ReceiptActivity.layer,
);

export const ReceiptsPage = ReceiptsPageNoDeps.pipe(Component.provide(receiptsLayer));
