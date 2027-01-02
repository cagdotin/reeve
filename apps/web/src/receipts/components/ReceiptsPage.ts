import { today } from "@reeve/contract/rules";
import type { ReceiptOverview } from "@reeve/contract/catalog";
import { AsyncResult } from "effect/reactivity";
import { Command } from "effect/ui";
import { HtmlSubscription } from "effect/ui/html";
import { Button } from "@reeve/ui/button";
import { Icon } from "@reeve/ui/icon";
import { Link, Plus } from "@reeve/ui/icons";
import { ChoiceSelect } from "@reeve/ui/select";
import { writeTo } from "#api/book-data";
import { whenDone } from "#api/operation";
import { AutoMatch } from "#api/operations";
import { money } from "#books/format";
import { AttentionAlerts } from "#components/attention";
import { Facets } from "#components/Facets";
import { FacetSelect } from "#components/FacetSelect";
import { ALL_TIME, CUSTOM_RANGE, RANGE_PRESETS, rangeItems } from "#components/insights";
import { plural } from "#components/plural";
import { DateSpan } from "#components/selection";
import { FilterBar, FilterChip, TableEmpty } from "#components/table";
import { onKey } from "#keys/keys";
import { Pane } from "#pane/components/Pane";
import { replaceWith, whileAsked } from "#navigation";
import { AppRoute } from "#routes";
import { FailureNote, isLoaded, Page, QueryBody } from "#shell/components/Page";
import { Notify } from "#toasts/services/Notify";
import { summaryTarget } from "../deletion.ts";
import {
  CHECK_NAMES,
  customFrom,
  emptyTable,
  inCustomRange,
  inRange,
  narrowBy,
  OPENING,
  PAGE_SIZE,
  searchesPastRange,
  sortBy,
  STATUS_GROUP,
  storeGroup,
  storesOf,
  toggleCheck,
  toggleStore,
} from "../list.ts";
import type { ReceiptList } from "../list.ts";
import { attentionItems } from "../overview.ts";
import { receiptPane, ReceiptRequestSchema } from "../request.ts";
import { listFrom, receiptsAt } from "../search.ts";
import { DeleteReceiptDialog } from "./DeleteReceipt.ts";
import { NewReceipt } from "./NewReceipt.ts";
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
    const { check, filters, query, sort } = list;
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
          props: { groups: [STATUS_GROUP], value: filters },
          onEmit: {
            Changed: ({ value }) => ReceiptsPageMessage.ChangedFilters({ filters: value }),
          },
        }),
        check === null
          ? null
          : FilterChip(h, {
              label: CHECK_NAMES[check],
              clearLabel: `Stop showing ${CHECK_NAMES[check].toLowerCase()}`,
              onClear: ReceiptsPageMessage.ClearedCheck(),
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
    AttentionAlerts(h, {
      items: attentionItems(overview.attention, (amount) => money(h.reads.book, amount)),
      isActive: ({ check }) => list.check === check,
      hrefOf: ({ check }) => AppRoute.print(receiptsAt(toggleCheck(list, check))),
    }),
    Bar(h, list, overview, { shown: receipts.length, total }),
    receipts.map((receipt) =>
      ReceiptRow(h, {
        book: h.reads.book,
        receipt,
        firstTransaction: overview.firstTransaction,
        onDelete: ReceiptsPageMessage.RequestedDelete({ receipt }),
        onStore: ReceiptsPageMessage.ClickedStore({ store: receipt.payeeId }),
      }),
    ),
    isLoaded(result) && receipts.length === 0
      ? h.div
          .class("grid justify-items-center")
          .children(
            TableEmpty(h, empty.text),
            empty.offerAllTime
              ? Button(h, { variant: "outline" })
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
      ClickedStore: ({ store }) => show($, toggleStore(list, store)),
      ClearedCheck: () => show($, narrowBy(list, { check: null })),
      ClickedAllTime: () => show($, inRange(list, null)),
      ClickedMore: () => show($, { ...list, limit: list.limit + PAGE_SIZE }),
      ClickedFindPayments: () =>
        $.run(
          AutoMatch.make(writeTo($.reads.book, {})).pipe(
            Command.map(
              whenDone(({ ambiguous, linked }) =>
                ReceiptsPageMessage.SucceededFindPayments({
                  linked: linked.length,
                  unsure: ambiguous.length,
                }),
              ),
            ),
          ),
        ),
      SucceededFindPayments: ({ linked, unsure }) =>
        $.run(
          Notify.make({
            type: linked > 0 ? "success" : "info",
            title: linked > 0 ? `Linked ${plural(linked, "payment")}` : "No new payment to link",
            ...(unsure > 0 && {
              description: `${plural(unsure, "receipt")} could be paid by more than one transaction. Open ${unsure === 1 ? "it" : "them"} to choose.`,
            }),
          }),
        ),
    });
  },
  view: (h, model) => {
    const { deleting } = model;
    const { overview } = h.queries;
    const list = listFrom(h.props.route.search, model);
    const request = receiptPane.shown(h.reads.pane);
    return Page(h, {
      title: "Receipts",
      width: "window",
      search: model.query,
      actions: h.div.class("contents").children(
        Button(h, {
          variant: "ghost",
          disabled: !isLoaded(overview),
          loading: h.isRunning(AutoMatch),
        })
          .attrs({
            "aria-label": "Find payments",
            title: "Look for the transactions that paid these receipts",
          })
          .on("click", ReceiptsPageMessage.ClickedFindPayments())
          .children(Icon(h, Link), h.span.class("max-md:hidden").children("Find payments")),
        Button(h, { variant: "ghost", disabled: !isLoaded(overview) })
          .attrs({ "aria-label": "New receipt", title: "New receipt" })
          .on("click", ReceiptsPageMessage.RequestedNew())
          .children(Icon(h, Plus), h.span.class("max-md:hidden").children("New receipt")),
      ),
      children: [
        QueryBody(h, overview, (value) => Rows(h, list, value)),
        request?._tag === "Creating"
          ? NewReceipt(h, { key: `new:${h.reads.pane.opened}`, props: { source: null } })
          : null,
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
