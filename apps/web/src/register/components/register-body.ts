import type { RegisterRow, Account, CategoryGroup, Payee } from "@reeve/contract";

import { today } from "@reeve/contract/rules";
import { constUndefined } from "effect/Function";
import { AsyncResult } from "effect/reactivity";
import { Button, ButtonLink } from "@reeve/ui/button";
import { Icon } from "@reeve/ui/icon";
import { Plus } from "@reeve/ui/icons";
import { scopeAt, scopeSearch, UNCATEGORIZED } from "#accounts/scope";
import { lazyPart } from "#load-part";
import { AttentionAlerts } from "#components/attention";
import { Facets } from "#components/Facets";
import { monthLabel } from "#components/months";
import { plural } from "#components/plural";
import {
  FilterChip,
  TableEmpty,
  TableFilterActions,
  TableSearch,
  TableToolbar,
} from "#components/table";
import { RuleEditor } from "#rules/components/RuleEditor";
import { AppRoute } from "#routes";
import { PageAlert } from "#shell/components/PageAlert";
import { allClear, openChecks, isNarrowed } from "../checks.ts";
import type { Attention } from "../checks.ts";
import { byMonth } from "../lines.ts";
import { shownRow, transactionPane, TransactionRequestSchema } from "../request.ts";
import type { TransactionRequest } from "../request.ts";
import {
  accountAt,
  CHECKS,
  emptyWords,
  filterFrom,
  filterGroups,
  isFiltered,
  summedAccounts,
} from "../search.ts";
import { isSelected } from "../selection.ts";
import { Balances } from "./balances.ts";
import { CategorizePane } from "./CategorizePane.ts";
import { EntryEditor } from "./EntryEditor.ts";
import { MonthRow, RegisterHeader, RegisterRowView } from "./register-table.ts";
import { SelectionBar } from "./SelectionBar.ts";
import { TransactionList } from "./transaction-list.ts";
import type { Selection } from "../selection.ts";
import { RegisterPageDefinition, RegisterPageMessage } from "./register-page.ts";

const NewReceipt = lazyPart("NewReceipt", () => import("#receipts/components/NewReceipt"));

interface RegisterData {
  readonly query: string;
  readonly selection: Selection;
  readonly accounts: readonly Account[];
  readonly groups: readonly CategoryGroup[];
  readonly payees: readonly Payee[];
  readonly rows: readonly RegisterRow[];
  readonly total: number;
}

const checks = RegisterPageDefinition.fragment(
  (h, attention: Attention, accounts: readonly Account[]) => {
    const { params, search } = h.props.route;
    const filter = filterFrom(search);
    const { missedSchedules } = attention;
    const open = openChecks({
      attention,
      book: h.reads.book,
      param: params.account,
      account: accounts.find(({ id }) => id === params.account),
      today: today(),
    });

    return h.div.class("contents").children(
      AttentionAlerts(h, {
        items: open,
        isActive: ({ narrows }) => isNarrowed(filter, narrows),
        onChoose: ({ narrows }) => RegisterPageMessage.ClickedCheck({ narrowing: narrows }),
      }),
      missedSchedules === 0
        ? null
        : PageAlert(h, {
            key: "missed",
            variant: "warning",
            title: plural(missedSchedules, "missed schedule"),
            action: ButtonLink(
              h,
              AppRoute.Schedules.href({ search: scopeSearch(params.account) }),
              { variant: "ghost" },
            ).children("Open Schedules"),
          }),
    );
  },
);

export const context = RegisterPageDefinition.fragment((h, accounts: readonly Account[]) => {
  const { account: param } = h.props.route.params;
  const only = accountAt(param);
  const account = accounts.find(({ id }) => id === param);
  const activity = AsyncResult.getOrElse(h.queries.activity, () => null);
  if (param === UNCATEGORIZED || (only !== null && account === undefined)) {
    return null;
  }
  const attention = activity?.attention ?? null;
  const open =
    attention === null
      ? []
      : openChecks({ attention, book: h.reads.book, param, account, today: today() });

  return h.div
    .key("context")
    .class("contents")
    .children(
      attention === null ? null : checks(h, attention, accounts),
      Balances(h, {
        book: h.reads.book,
        accounts: summedAccounts(param, accounts),
        reconciledThrough: only === null ? null : (attention?.lastReconciled ?? null),
        closed: account?.closed === true,
        allClear: attention === null ? null : allClear(open, attention),
      }),
    );
});

const filters = RegisterPageDefinition.fragment((h, data: RegisterData) => {
  const { params, search } = h.props.route;
  const { check, filters: value, month } = filterFrom(search);
  const only = accountAt(params.account);
  const { payees, ...others } = value;
  return h.div.class("contents").children(
    TableSearch(h, {
      label: "Search transactions",
      query: data.query,
      onQuery: (query) => RegisterPageMessage.UpdatedQuery({ query }),
    }),
    TableFilterActions(h).children(
      Facets(h, {
        props: {
          groups: filterGroups(
            only === null ? summedAccounts(params.account, data.accounts) : null,
            data.groups,
          ),
          value,
        },
        onEmit: {
          Changed: (event) => RegisterPageMessage.ChangedFilters({ filters: event.value }),
        },
      }),
      payees === undefined
        ? null
        : FilterChip(h, {
            label: payees.length === 1 ? "One payee" : `${payees.length} payees`,
            clearLabel: "Remove the Payee filter",
            onClear: RegisterPageMessage.ChangedFilters({ filters: others }),
          }),
      month === undefined
        ? null
        : FilterChip(h, {
            label: monthLabel(month),
            clearLabel: `Clear ${monthLabel(month)}`,
            onClear: RegisterPageMessage.ChangedMonth({ month: null }),
          }),
      check === undefined
        ? null
        : FilterChip(h, {
            label: CHECKS[check],
            clearLabel: `Stop showing only: ${CHECKS[check]}`,
            onClear: RegisterPageMessage.ClickedClearCheck(),
          }),
    ),
  );
});

const loadMore = RegisterPageDefinition.fragment((h, { rows, total }: RegisterData) =>
  rows.length < total
    ? h.div
        .key("more")
        .class("flex justify-center p-3")
        .children(
          Button(h, { variant: "outline" })
            .on("click", RegisterPageMessage.ClickedLoadMore())
            .children(`Load more (${total - rows.length} more)`),
        )
    : null,
);

const emptyText = ({ params, search }: ReturnType<typeof AppRoute.Register>, query: string) =>
  emptyWords(params.account, isFiltered(query, filterFrom(search)));

export const table = RegisterPageDefinition.fragment((h, data: RegisterData, canAdd: boolean) => {
  const { rows, selection } = data;
  const { book } = h.reads;
  const account = accountAt(h.props.route.params.account);
  const request = transactionPane.shown(h.reads.pane);
  const edited = shownRow(request, rows);
  const months = byMonth(rows);
  const receipts = new Map(
    AsyncResult.getOrElse(h.queries.receipts, () => []).map((each) => [each.transactionId, each]),
  );
  const columns = {
    severalAccounts: account === null,
    showBalance: account !== null && rows.some(({ balance }) => balance !== null),
  };

  const line = (row: RegisterRow) =>
    RegisterRowView(h, {
      ...columns,
      book,
      row,
      selected: isSelected(selection, row),
      selecting: selection.length > 0,
      open: edited?.postingId === row.postingId,
      receipts: receipts.get(row.transactionId),
      onSelect: RegisterPageMessage.ToggledRows({ rows: [row] }),
      onEdit: RegisterPageMessage.ClickedRow({ row }),
      onToggleCleared: RegisterPageMessage.ToggledCleared({ row }),
      onOpenAccount: RegisterPageMessage.ClickedAccount({ account: row.accountId }),
      onAttach: RegisterPageMessage.ClickedAttach({
        source: {
          transactionId: row.transactionId,
          date: row.date,
          payeeId: row.payeeId,
          payee: row.payee,
          amount: row.amount,
        },
      }),
    });

  return h.div
    .key("table")
    .class("contents")
    .children(
      h.div
        .class("sticky top-(--sticky-top) z-20 bg-background")
        .attr("data-testid", "register-filters")
        .children(
          SelectionBar(h, {
            props: { ids: selection.map(({ id }) => id), account },
            slots: { filters: filters(h, data) },
            onEmit: {
              RequestedCategorize: () => RegisterPageMessage.RequestedCategorize(),
              RequestedDelete: () =>
                RegisterPageMessage.RequestedDelete({ ids: selection.map(({ id }) => id) }),
              RequestedClear: () => RegisterPageMessage.RequestedClear(),
            },
          }),
          RegisterHeader(h, {
            ...columns,
            allSelected: rows.length > 0 && rows.every((row) => isSelected(selection, row)),
            onSelectAll: (on) => RegisterPageMessage.ToggledAll({ rows: on ? rows : [] }),
          }),
        ),
      months.length > 1
        ? months.flatMap((group) => [
            MonthRow(h, {
              group,
              selected: group.rows.filter((row) => isSelected(selection, row)).length,
              selecting: selection.length > 0,
              onSelect: RegisterPageMessage.ToggledRows({ rows: group.rows }),
              onShow: RegisterPageMessage.ChangedMonth({ month: group.name }),
            }),
            ...group.rows.map(line),
          ])
        : rows.map(line),
      loadMore(h, data),
      rows.length > 0
        ? null
        : TableEmpty(h, emptyText(h.props.route, data.query)).children(
            canAdd
              ? [
                  " ",
                  Button(h, { variant: "link" })
                    .on("click", RegisterPageMessage.RequestedNew())
                    .children("Add one"),
                ]
              : null,
          ),
    );
});

export const phoneList = RegisterPageDefinition.fragment(
  (h, data: RegisterData, canAdd: boolean) => {
    const { rows } = data;
    return h.div
      .key("phone")
      .class("relative flex min-h-0 flex-1 flex-col")
      .children(
        context(h, data.accounts),
        TableToolbar(h).children(filters(h, data)),
        TransactionList(h, {
          book: h.reads.book,
          rows,
          severalAccounts: accountAt(h.props.route.params.account) === null,
          onOpen: (row) => RegisterPageMessage.ClickedRow({ row }),
        }),
        loadMore(h, data),
        rows.length > 0 ? null : TableEmpty(h, emptyText(h.props.route, data.query)),
        h.div.class("h-20"),
        canAdd
          ? Button(h, {
              size: "icon",
              class: "fixed end-4 bottom-16 z-20 size-12 shadow-lg [&_svg]:size-6!",
            })
              .attr("aria-label", "Add transaction")
              .on("click", RegisterPageMessage.RequestedNew())
              .children(Icon(h, Plus))
          : null,
      );
  },
);

export const paneContent = RegisterPageDefinition.fragment(
  (h, request: TransactionRequest, data: RegisterData) => {
    const { opened } = h.reads.pane;
    const { accounts, groups, payees, rows } = data;
    const editor = (row: RegisterRow | null) =>
      EntryEditor(h, {
        key: `entry:${opened}`,
        props: {
          book: h.reads.book,
          row,
          account: accountAt(h.props.route.params.account),
          accounts,
          groups,
          payees,
        },
        onEmit: {
          RequestedBack: constUndefined,
          RequestedDelete: () =>
            RegisterPageMessage.RequestedDelete({
              ids: row === null ? [] : [row.transactionId],
            }),
        },
      });

    return TransactionRequestSchema.match(request, {
      Adding: () => editor(null),
      Editing: () => editor(shownRow(request, rows)),
      Categorizing: () =>
        CategorizePane(h, {
          key: `categorize:${opened}`,
          props: { selection: data.selection, groups },
          onEmit: { Saved: () => RegisterPageMessage.CategorizedSelection() },
        }),
      AddingReceipt: ({ source }) => NewReceipt(h, { key: `receipt:${opened}`, props: { source } }),
      WritingRule: ({ rule }) =>
        RuleEditor(h, {
          key: `rule:${opened}`,
          props: { rule, scope: scopeAt(h.props.route) },
        }),
    });
  },
);
