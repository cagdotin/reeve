import { RegisterRow } from "@reeve/contract";
import { FEATURES } from "@reeve/contract/features";
import { today } from "@reeve/contract/rules";
import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { ListAccounts } from "#accounts/queries/ListAccounts";
import { UNCATEGORIZED } from "#accounts/scope";
import { inBook } from "#api/book-data";
import { FailureSchema } from "#api/failure";
import { OpenBook } from "#books/components/OpenBook";
import { ListCategories } from "#categories/queries/ListCategories";
import { FacetValueSchema } from "#components/facet-values";
import { Pane } from "#pane/components/Pane";
import { ListPayees } from "#payees/queries/ListPayees";
import { ReceiptSourceSchema } from "#receipts/source";
import { AppRoute } from "#routes";
import { Screen } from "#shell/components/Screen";
import { NarrowingSchema } from "../checks.ts";
import { AccountActivity } from "../queries/AccountActivity.ts";
import { ListTransactions } from "../queries/ListTransactions.ts";
import { TransactionsWithReceipts } from "../queries/TransactionsWithReceipts.ts";
import { accountAt, filterFrom, registerInput, scopeOf } from "../search.ts";
import { SelectionSchema } from "../selection.ts";

export const RegisterPageMessage = UiSchema.TaggedEnum({
  ChangedScope: {},
  ChangedPane: { closed: Schema.Boolean, asking: Schema.Boolean },
  UpdatedQuery: { query: Schema.String },
  ChangedFilters: { filters: FacetValueSchema },
  ChangedMonth: { month: Schema.NullOr(Schema.String) },
  ClickedClearCheck: {},
  ClickedCheck: { narrowing: NarrowingSchema },
  ClickedLoadMore: {},
  RequestedNew: {},
  ClickedRow: { row: RegisterRow },
  ClickedAccount: { account: Schema.String },
  ToggledCleared: { row: RegisterRow },
  ToggledRows: { rows: Schema.Array(RegisterRow) },
  ToggledAll: { rows: Schema.Array(RegisterRow) },
  RequestedCategorize: {},
  RequestedClear: {},
  RequestedDelete: { ids: Schema.Array(Schema.String) },
  DeletedTransactions: {},
  CategorizedSelection: {},
  ClickedFirstAccount: {},
  ClosedFirstAccount: {},
  ClickedAttach: { source: ReceiptSourceSchema },
  ClosedAttach: {},
  FailedUpdate: FailureSchema.fields,
});

export const RegisterPageModel = Schema.Struct({
  query: Schema.String,
  limit: Schema.Finite,
  selection: SelectionSchema,
  clearing: Schema.Boolean,
  deletion: Schema.NullOr(
    Schema.Struct({ asked: Schema.Finite, ids: Schema.Array(Schema.String) }),
  ),
  addingAccount: Schema.Boolean,
  attaching: Schema.NullOr(ReceiptSourceSchema),
});

export const RegisterPageDefinition = Html.component({
  name: "RegisterPage",
  props: Schema.Struct({ route: AppRoute.subset(["Register"]) }),
  model: RegisterPageModel,
  message: RegisterPageMessage,
  reads: {
    book: OpenBook,
    screen: Screen,
    pane: {
      provider: Pane,
      onChange: ({ asking, request }) =>
        RegisterPageMessage.ChangedPane({ closed: request === null, asking }),
    },
  },
  queries: {
    accounts: { query: ListAccounts, args: ({ reads }) => inBook(reads.book, { closed: true }) },
    categories: {
      query: ListCategories,
      args: ({ reads }) => ({ params: { book: reads.book.id } }),
    },
    payees: { query: ListPayees, args: ({ reads }) => ({ params: { book: reads.book.id } }) },
    register: {
      query: ListTransactions,
      args: ({ model, props, reads }) =>
        inBook(reads.book, {
          ...registerInput({
            ...filterFrom(props.route.search),
            param: props.route.params.account,
            query: model.query,
            today: today(),
          }),
          limit: model.limit,
        }),
    },
    activity: {
      query: AccountActivity,
      args: ({ props, reads }) => {
        const { account } = props.route.params;

        return account === UNCATEGORIZED
          ? undefined
          : inBook(reads.book, { ...scopeOf(account), months: 1 });
      },
    },
    receipts: {
      query: TransactionsWithReceipts,
      args: ({ props, reads }) => {
        const account = accountAt(props.route.params.account);

        return FEATURES.purchases
          ? inBook(reads.book, account === null ? {} : { account })
          : undefined;
      },
    },
  },
});
