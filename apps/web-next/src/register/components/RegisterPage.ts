import type { Account } from "@reeve/contract";
import { Layer } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component } from "effect/ui";
import { Button } from "@reeve/ui-next/button";
import { Icon } from "@reeve/ui-next/icon";
import { Ellipsis, Plus, StickyNote } from "@reeve/ui-next/icons";
import { AccountBankStatus } from "#accounts/components/AccountBankStatus";
import { AccountDialog } from "#accounts/components/AccountDialog";
import { AccountMenu } from "#accounts/components/AccountMenu";
import { scopeAt, scopeTitle, UNCATEGORIZED } from "#accounts/scope";
import { CloseAccount } from "#accounts/services/CloseAccount";
import { ExportTransactions } from "#accounts/services/ExportTransactions";
import { ReconcileAccount } from "#accounts/services/ReconcileAccount";
import { ReopenAccount } from "#accounts/services/ReopenAccount";
import { UpdateAccount } from "#accounts/services/UpdateAccount";
import { describeFailure } from "#api/failure";
import { ListCategories } from "#categories/queries/ListCategories";
import { loadPart } from "#load-part";
import { goToRoute, replaceWith } from "#navigation";
import { NotesButton } from "#notes/components/NotesButton";
import { SetNote } from "#notes/services/SetNote";
import { Pane, PaneMessage } from "#pane/components/Pane";
import { SuggestedMerges } from "#payees/components/SuggestedMerges";
import { ListPayees } from "#payees/queries/ListPayees";
import { SuggestedMerges as SuggestedMergesQuery } from "#payees/queries/SuggestedMerges";
import { KeepPayeesApart } from "#payees/services/KeepPayeesApart";
import { MergePayees } from "#payees/services/MergePayees";
import { ruleEditorLayer, transactionRulesLayer } from "#rules/layers";
import { AppRoute } from "#routes";
import { Page, QueryBody } from "#shell/components/Page";
import { notifyFailure } from "#toasts/services/Notify";
import { toggleNarrowing } from "../checks.ts";
import { AccountActivity } from "../queries/AccountActivity.ts";
import { GetTransaction } from "../queries/GetTransaction.ts";
import { ListTransactions } from "../queries/ListTransactions.ts";
import { PendingRuleCategories } from "../queries/PendingRuleCategories.ts";
import { TransactionsWithReceipts } from "../queries/TransactionsWithReceipts.ts";
import { transactionPane, TransactionRequestSchema } from "../request.ts";
import type { TransactionRequest } from "../request.ts";
import { accountAt, filterFrom, PAGE, searchFrom } from "../search.ts";
import type { RegisterFilter } from "../search.ts";
import { isSelected, selectRows, toggleRows } from "../selection.ts";
import type { Selection } from "../selection.ts";
import { ApplyRuleCategories } from "../services/ApplyRuleCategories.ts";
import { CreateTransaction } from "../services/CreateTransaction.ts";
import { DeleteTransactions } from "../services/DeleteTransactions.ts";
import { ImportTransactions } from "../services/ImportTransactions.ts";
import { InspectDeletion } from "../services/InspectDeletion.ts";
import { MakeTransfer } from "../services/MakeTransfer.ts";
import { MergeTransactions } from "../services/MergeTransactions.ts";
import { PreviewImport } from "../services/PreviewImport.ts";
import { ReadBankFile } from "../services/ReadBankFile.ts";
import { UpdateTransaction } from "../services/UpdateTransaction.ts";
import { UpdateTransactions } from "../services/UpdateTransactions.ts";
import { DeletionPrompt } from "./DeletionPrompt.ts";
import { PendingRules } from "./PendingRules.ts";
import { RegisterPageDefinition, RegisterPageMessage } from "./register-page.ts";
import type { RegisterPageModel } from "./register-page.ts";
import { context, paneContent, phoneList, table } from "./register-body.ts";
import { RegisterKeys } from "./RegisterKeys.ts";

const AttachReceipt = Component.lazy(
  "AttachReceipt",
  loadPart(
    () => import("#receipts/components/AttachReceipt"),
    (module) => module.AttachReceipt,
  ),
);

const handles = RegisterPageDefinition.update(($) => $.model);

type Step = Parameters<typeof handles>[0];

const isCategorizing = ({ reads }: Step) =>
  transactionPane.shown(reads.pane)?._tag === "Categorizing";

const narrow = ($: Step, change: (filter: RegisterFilter) => RegisterFilter) => {
  const { params, search } = $.props.route;

  return $.run(
    replaceWith(AppRoute.Register({ params, search: searchFrom(change(filterFrom(search))) })),
  );
};

const select = ($: Step, selection: Selection) =>
  selection.length === 0 && isCategorizing($)
    ? $.evolve({ clearing: true }).send(Pane, PaneMessage.RequestedClose())
    : $.evolve({ selection });

const opening = (request: TransactionRequest) => transactionPane.open(request);

const canAddTo = (param: string, account: Account | undefined) =>
  param !== UNCATEGORIZED && account?.closed !== true;

const actions = RegisterPageDefinition.fragment(
  (h, account: Account | undefined, canAdd: boolean) => {
    const single = accountAt(h.props.route.params.account) !== null;

    const unloaded = [
      Button(h, {
        size: "icon-xs",
        variant: "ghost",
        class: "text-muted-foreground",
        disabled: true,
      })
        .key("note")
        .attr("aria-label", "Add note")
        .children(Icon(h, StickyNote)),
      Button(h, { size: "icon", variant: "ghost", disabled: true })
        .key("menu")
        .attr("aria-label", "Account actions")
        .children(Icon(h, Ellipsis)),
    ];

    return h.div.class("contents").children(
      canAdd
        ? Button(h, { variant: "ghost", class: "max-md:hidden" })
            .on("click", RegisterPageMessage.RequestedNew())
            .children(Icon(h, Plus), "Add transaction")
        : null,
      single && account === undefined ? unloaded : null,
      account === undefined
        ? null
        : h.div
            .key(account.id)
            .class("contents")
            .children(
              AccountBankStatus(h, { props: { account: account.id } }),
              NotesButton(h, {
                props: { id: account.id, note: account.notes, class: "opacity-100" },
              }),
              AccountMenu(h, { props: { account } }),
            ),
    );
  },
);

const middle = RegisterPageDefinition.fragment((h) =>
  h.div.class(
    "flex flex-1 flex-col items-center justify-center gap-3 text-sm text-muted-foreground",
  ),
);

const noAccounts = RegisterPageDefinition.fragment((h, addingAccount: boolean) =>
  Page(h, {
    title: "Transactions",
    children: [
      middle(h).children(
        "No accounts yet.",
        Button(h, { variant: "outline" })
          .on("click", RegisterPageMessage.ClickedFirstAccount())
          .children(Icon(h, Plus), "Add your first account"),
      ),
      AccountDialog(h, {
        props: { open: addingAccount },
        onEmit: { Closed: () => RegisterPageMessage.ClosedFirstAccount() },
      }),
    ],
  }),
);

const prompts = RegisterPageDefinition.fragment(
  (h, { attaching, deletion }: typeof RegisterPageModel.Type) =>
    h.div
      .key("prompts")
      .class("contents")
      .children(
        deletion === null
          ? null
          : DeletionPrompt(h, {
              key: `delete:${deletion.asked}`,
              props: { book: h.reads.book, ids: deletion.ids },
              onEmit: { Removed: () => RegisterPageMessage.DeletedTransactions() },
            }),
        attaching === null
          ? null
          : AttachReceipt(h, {
              key: `attach:${attaching.transactionId}`,
              props: { source: attaching },
              onEmit: { Closed: () => RegisterPageMessage.ClosedAttach() },
              fallback: () => h.div.attr("hidden", ""),
            }),
      ),
);

export const RegisterPageNoDeps = RegisterPageDefinition.make({
  init: () => ({
    query: "",
    limit: PAGE,
    selection: [],
    clearing: false,
    deletion: null,
    addingAccount: false,
    attaching: null,
  }),
  onPropsChange: (props, previous) =>
    props.route.params.account === previous.route.params.account
      ? undefined
      : RegisterPageMessage.ChangedScope(),
  update: ($, message) =>
    RegisterPageMessage.match(message, {
      ChangedScope: () =>
        $.evolve({ limit: PAGE, selection: [], clearing: false }).send(
          Pane,
          PaneMessage.LeftPage(),
        ),
      ChangedPane: ({ asking, closed }) => {
        if (!$.model.clearing || asking) {
          return $.model;
        }

        return closed
          ? $.evolve({ clearing: false, selection: [] })
          : $.evolve({ clearing: false });
      },
      UpdatedQuery: ({ query }) => $.evolve({ query }),
      ChangedFilters: ({ filters: next }) => narrow($, (filter) => ({ ...filter, filters: next })),
      ChangedMonth: ({ month }) =>
        narrow($, (filter) => ({ ...filter, month: month ?? undefined })),
      ClickedClearCheck: () => narrow($, (filter) => ({ ...filter, check: undefined })),
      ClickedCheck: ({ narrowing }) => narrow($, (filter) => toggleNarrowing(filter, narrowing)),
      ClickedLoadMore: () => $.evolve({ limit: (limit) => limit + PAGE }),
      RequestedNew: () => $.send(Pane, opening(TransactionRequestSchema.Adding())),
      ClickedRow: ({ row }) =>
        $.send(
          Pane,
          opening(
            $.model.selection.length > 1 && isSelected($.model.selection, row)
              ? TransactionRequestSchema.Categorizing()
              : TransactionRequestSchema.Editing({ row }),
          ),
        ),
      ClickedAccount: ({ account }) => $.run(goToRoute(AppRoute.Register({ params: { account } }))),
      ToggledCleared: ({ row }) =>
        $.run(
          UpdateTransaction.make({
            params: { book: $.reads.book.id, id: row.transactionId },
            payload: { account: row.accountId, cleared: !row.cleared },
          }).pipe(
            Command.match({
              onSuccess: () => Component.noop,
              onFailure: (problem) => RegisterPageMessage.FailedUpdate(describeFailure(problem)),
            }),
          ),
        ),
      ToggledRows: ({ rows }) => select($, toggleRows($.model.selection, rows)),
      ToggledAll: ({ rows }) => select($, selectRows(rows)),
      RequestedCategorize: () => $.send(Pane, opening(TransactionRequestSchema.Categorizing())),
      RequestedClear: () => select($, []),
      RequestedDelete: ({ ids }) =>
        $.evolve({ deletion: { asked: ($.model.deletion?.asked ?? 0) + 1, ids } }),
      DeletedTransactions: () => {
        const gone = $.model.deletion?.ids ?? [];
        const request = transactionPane.shown($.reads.pane);
        const editsGone = request?._tag === "Editing" && gone.includes(request.row.transactionId);

        const next = $.evolve({
          selection: (selection) => selection.filter(({ id }) => !gone.includes(id)),
        });

        return editsGone || isCategorizing($)
          ? next.send(Pane, PaneMessage.CancelledEditor())
          : next;
      },
      CategorizedSelection: () => $.evolve({ selection: [] }),
      ClickedFirstAccount: () => $.evolve({ addingAccount: true }),
      ClosedFirstAccount: () => $.evolve({ addingAccount: false }),
      ClickedAttach: ({ source }) => $.evolve({ attaching: source }),
      ClosedAttach: () => $.evolve({ attaching: null }),
      FailedUpdate: (problem) => $.run(notifyFailure(problem)),
    }),
  view: (h, model) => {
    const { route } = h.props;
    const { account: param } = route.params;
    const only = accountAt(param);
    const listed = AsyncResult.getOrElse(h.queries.accounts, () => null);
    const accounts = listed ?? [];
    const account = accounts.find(({ id }) => id === param);
    const payees = AsyncResult.getOrElse(h.queries.payees, () => []);
    const request = transactionPane.shown(h.reads.pane);
    const canAdd = canAddTo(param, account);

    if (listed?.length === 0) {
      return noAccounts(h, model.addingAccount);
    }

    if (only !== null && listed !== null && account === undefined) {
      return Page(h, {
        title: "Transactions",
        children: [middle(h).children("No such account.")],
      });
    }

    const loaded = AsyncResult.all({
      page: h.queries.register,
      groups: h.queries.categories,
    });

    return Page(h, {
      title: only === null ? scopeTitle(param, "") : (account?.name ?? "Transactions"),
      width: "window",
      actions: actions(h, account, canAdd),
      children: [
        SuggestedMerges(h, { props: { scope: scopeAt(route), everyone: payees } }),
        PendingRules(h, { props: { scope: scopeAt(route) } }),
        QueryBody(h, loaded, ({ groups, page }) => {
          const { query, selection } = model;
          const { rows, total } = page;
          const data = { accounts, groups, payees, query, rows, selection, total };

          return h.div
            .class("contents")
            .children(
              ...(h.reads.screen.phone
                ? [phoneList(h, data, canAdd)]
                : [context(h, accounts), table(h, data, canAdd)]),
              request === null ? null : paneContent(h, request, data),
            );
        }),
        prompts(h, model),
        RegisterKeys(h, {
          props: {
            adds: canAdd,
            clears: model.selection.length > 0 && h.reads.pane.request === null,
          },
          onEmit: {
            RequestedNew: () => RegisterPageMessage.RequestedNew(),
            RequestedClear: () => RegisterPageMessage.RequestedClear(),
          },
        }),
      ],
    });
  },
});

const registerLayer = Layer.mergeAll(
  ruleEditorLayer,
  transactionRulesLayer,
  AccountActivity.layer,
  ApplyRuleCategories.layer,
  CloseAccount.layer,
  CreateTransaction.layer,
  DeleteTransactions.layer,
  ExportTransactions.layer,
  GetTransaction.layer,
  ImportTransactions.layer,
  InspectDeletion.layer,
  KeepPayeesApart.layer,
  ListCategories.layer,
  ListPayees.layer,
  ListTransactions.layer,
  MakeTransfer.layer,
  MergePayees.layer,
  MergeTransactions.layer,
  PendingRuleCategories.layer,
  PreviewImport.layer,
  ReadBankFile.layer,
  ReconcileAccount.layer,
  ReopenAccount.layer,
  SetNote.layer,
  SuggestedMergesQuery.layer,
  TransactionsWithReceipts.layer,
  UpdateAccount.layer,
  UpdateTransaction.layer,
  UpdateTransactions.layer,
);

export const RegisterPage = RegisterPageNoDeps.pipe(Component.provide(registerLayer));
