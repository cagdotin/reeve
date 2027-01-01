import {
  availableCatalog,
  checkInput,
  inOneBook,
  isOperationEnabled,
  DEFAULT_BOOK,
} from "@reeve/contract/catalog";
import type { OperationName } from "@reeve/contract/catalog";
import { inArray } from "drizzle-orm";
import { Effect, Predicate } from "effect";
import { InvalidRequest } from "@reeve/contract";
import type { Transaction } from "@reeve/contract";
import * as t from "./db/schema.ts";
import type { Handler, OperationError, OperationSuccess, SlicedHandler } from "./handler.ts";
import type { Slices } from "./slices.ts";
import { importHandlers, importTransactions } from "./imports/handlers.ts";
import { bankHandlers } from "./bank/handlers.ts";
import { receiptHandlers } from "./receipts/handlers.ts";
import { failure, inTurn, runInBook, runInSlices } from "./run-in-book.ts";
import type { DomainError } from "./run-in-book.ts";
import {
  moveBudgetCategoryReceipts,
  movePayeeReceipts,
  moveTransactionReceipts,
  keepingPhotoFiles,
  settle,
} from "./receipts/compatibility.ts";
import { reportHandlers } from "./reports/handlers.ts";
import { projectionHandlers } from "./reports/projections.ts";
import { recordAuthor, refuseStepOfAnother } from "./step-authors.ts";
import { applyRules, changeRule, createRule, ruleHandlers } from "./rules/handlers.ts";
import { scheduleHandlers } from "./schedules/handlers.ts";
import { templateHandlers } from "./templates/handlers.ts";
import { refuseNoteOnNothing, setNote, writeSettings, readSettings } from "./book.ts";
import type { Book } from "./book.ts";
import { Books } from "./books.ts";
import { reverseLatest } from "./db/open.ts";
import {
  applyBudgetAction,
  coverOverbudgeted,
  coverOverspending,
  holdForNextMonth,
  moveBudget,
  resetHold,
  setBudget,
  setCarryover,
} from "./budget/actions.ts";
import { getBudget } from "./budget/view.ts";
import { budgetTransactions } from "./budget/records.ts";
import {
  closeAccount,
  createAccount,
  deleteAccount,
  listAccounts,
  listLedgerAccounts,
  moveAccount,
  reconcileAccount,
  reopenAccount,
  updateAccount,
} from "./ledger/accounts.ts";
import {
  createCategory,
  createCategoryGroup,
  deleteCategory,
  deleteCategoryGroup,
  listCategories,
  checkCategoryDepth,
  moveCategory,
  moveCategoryGroup,
  updateCategory,
  updateCategoryGroup,
} from "./ledger/categories.ts";
import { categoryRow } from "./ledger/account-row.ts";
import {
  createPayee,
  deletePayees,
  getPayee,
  listPayees,
  mergePayees,
  updatePayee,
} from "./ledger/payees.ts";
import { renameFutureImports } from "./rules/learn.ts";
import { fillRuleCategories } from "./rules/pending.ts";
import { keepPayeesApart, suggestPayeeMerges } from "./ledger/payee-likeness.ts";
import { accountActivity } from "./ledger/account-activity.ts";
import { payeeActivity } from "./ledger/payee-activity.ts";
import { listRegister } from "./ledger/register.ts";
import * as transactions from "./ledger/transactions.ts";

const arrived = (book: Book, { id }: Transaction): Transaction => {
  settle(book, { transactions: [id] });
  return transactions.getTransaction(book.db, id);
};

const transactionsOf = (book: Book, payees: readonly string[]): string[] =>
  book.db
    .select({ id: t.transactions.id })
    .from(t.transactions)
    .where(inArray(t.transactions.payeeId, [...payees]))
    .all()
    .map(({ id }) => id);

export const handlers = {
  list_books: (books) => books.list,
  create_book: (books, input) => books.create(input),
  get_book: (book) => ({ id: book.id, file: book.file, settings: readSettings(book.db) }),
  update_book: (book, input) => {
    if (input.categoryDepth !== undefined) {
      checkCategoryDepth(book, input.categoryDepth);
    }
    writeSettings(book.db, input);
    return readSettings(book.db);
  },
  set_default_book: (books, input) => books.setDefault(input.id),
  check_book: (books, input) => books.check(input.id),
  delete_book: (books, input) => Effect.as(books.remove(input.id), { deleted: input.id }),
  undo: (book, { by }) => {
    const refuse = by === undefined ? undefined : refuseStepOfAnother(book, by);
    return {
      done: keepingPhotoFiles(book, () => reverseLatest(book.client, "undo", { refuse })),
    };
  },
  redo: (book) => ({
    done: keepingPhotoFiles(book, () =>
      reverseLatest(book.client, "redo", { onStep: recordAuthor(book) }),
    ),
  }),
  set_note: (book, input) => {
    refuseNoteOnNothing(book.db, input.id);
    return { id: input.id, note: setNote(book.db, input.id, input.note) };
  },

  list_accounts: listAccounts,
  account_activity: accountActivity,
  list_ledger_accounts: listLedgerAccounts,
  create_account: createAccount,
  update_account: updateAccount,
  move_account: moveAccount,
  close_account: closeAccount,
  reopen_account: (book, input) => reopenAccount(book, input.id),
  delete_account: (book, input) => deleteAccount(book, input.id),
  reconcile_account: reconcileAccount,

  list_categories: listCategories,
  create_category_group: createCategoryGroup,
  update_category_group: updateCategoryGroup,
  move_category_group: moveCategoryGroup,
  delete_category_group: (book, input) => {
    if (input.transferCategory !== undefined) {
      categoryRow(book.db, input.transferCategory);
      const members = listCategories(book).find((group) => group.id === input.id)?.categories ?? [];
      moveBudgetCategoryReceipts(
        book,
        members.map((category) => category.id),
        input.transferCategory,
      );
    }
    return deleteCategoryGroup(book, input);
  },
  create_category: createCategory,
  update_category: updateCategory,
  move_category: moveCategory,
  delete_category: (book, input) => {
    if (input.transferCategory !== undefined && input.transferCategory !== input.id) {
      categoryRow(book.db, input.transferCategory);
      moveBudgetCategoryReceipts(book, [input.id], input.transferCategory);
    }
    return deleteCategory(book, input);
  },
  list_payees: listPayees,
  payee_activity: payeeActivity,
  create_payee: createPayee,
  update_payee: (book, { renameImports, ...input }) => {
    const before = getPayee(book.db, input.id);
    const payee = updatePayee(book, input);
    if (renameImports === true) {
      renameFutureImports(book.db, payee, [before.name]);
    }
    if (payee.name !== before.name) {
      fillRuleCategories(book, { payee: payee.id });
      settle(book, { transactions: transactionsOf(book, [payee.id]) });
    }
    return payee;
  },
  merge_payees: (book, { renameImports, name, ...input }) => {
    const before = getPayee(book.db, input.target);
    const formerNames = input.merge.map((id) => getPayee(book.db, id).name);
    const isRenamed = name !== undefined && name !== before.name;
    const named = transactionsOf(book, isRenamed ? [...input.merge, input.target] : input.merge);
    movePayeeReceipts(book, input.merge, input.target);
    const merged = mergePayees(book, input);
    const payee = isRenamed ? updatePayee(book, { id: input.target, name }) : merged;
    if (renameImports === true) {
      renameFutureImports(book.db, payee, [...formerNames, before.name]);
    }
    fillRuleCategories(book, { payee: payee.id });
    settle(book, { transactions: named });
    return payee;
  },
  delete_payees: (book, input) => deletePayees(book, input.ids),
  suggest_payee_merges: (book, input) => ({ groups: suggestPayeeMerges(book, input) }),
  keep_payees_apart: (book, input) => ({ pairs: keepPayeesApart(book, input.payees) }),

  list_transactions: listRegister,
  get_transaction: (book, input) => transactions.getTransaction(book.db, input.id),
  create_transaction: (book, input) => arrived(book, transactions.createTransaction(book, input)),
  create_journal_entry: (book, input) =>
    arrived(book, transactions.createJournalEntry(book, input)),
  update_transaction: (book, input) => arrived(book, transactions.updateTransaction(book, input)),
  update_transactions: (book, input) => {
    transactions.updateTransactions(book, input);
    settle(book, { transactions: input.ids });
    return input.ids.map((id) => transactions.getTransaction(book.db, id));
  },
  categorize_transactions: transactions.categorizeTransactions,
  delete_transactions: transactions.deleteConfirmed,
  duplicate_transactions: (book, input) => {
    const copies = transactions.duplicateTransactions(book, input.ids).map(({ id }) => id);
    settle(book, { transactions: copies });
    return copies.map((id) => transactions.getTransaction(book.db, id));
  },
  merge_transactions: (book, input) => {
    if (input.keep !== input.drop) {
      transactions.getTransaction(book.db, input.keep);
      moveTransactionReceipts(book, input.drop, input.keep);
    }
    return arrived(book, transactions.mergeTransactions(book, input));
  },
  make_transfer: (book, input) => {
    if (input.from !== input.to) {
      transactions.getTransaction(book.db, input.from);
      moveTransactionReceipts(book, input.to, input.from);
    }
    return transactions.makeTransfer(book, input);
  },

  get_budget: getBudget,
  budget_transactions: budgetTransactions,
  set_budget: setBudget,
  set_carryover: setCarryover,
  move_budget: moveBudget,
  cover_overspending: coverOverspending,
  cover_overbudgeted: coverOverbudgeted,
  hold_for_next_month: holdForNextMonth,
  reset_hold: resetHold,
  apply_budget_action: applyBudgetAction,
  ...ruleHandlers,
  ...scheduleHandlers,
  ...importHandlers,
  ...reportHandlers,
  ...projectionHandlers,
  ...templateHandlers,
  ...receiptHandlers,
  ...bankHandlers,
} satisfies { readonly [K in OperationName]: Handler<K> };

type AnyOperationError = OperationError<OperationName>;

type AnyOperationSuccess = OperationSuccess<OperationName>;

type AnyHandler = (
  owner: Book | Books["Service"],
  input: CheckedInput,
  books?: Books["Service"],
) => AnyOperationSuccess | Effect.Effect<AnyOperationSuccess, AnyOperationError>;

type AnySlicedHandler = (book: Book, input: CheckedInput) => Slices<AnyOperationSuccess>;

type CheckedInput = Effect.Success<ReturnType<typeof checkInput>>;

const handlerOf = (name: OperationName): AnyHandler =>
  // SAFETY: `handlers` satisfies Handler<K> for every name, and runOperation gives the handler that name's own checked input and owner.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- TypeScript cannot relate a name chosen at runtime to its own handler's input.
  handlers[name] as AnyHandler;

const slicedHandlers = {
  apply_rules: applyRules,
  create_rule: createRule,
  update_rule: changeRule,
  import_transactions: importTransactions,
} satisfies { readonly [K in OperationName]?: SlicedHandler<K> };

const slicedHandlerOf = (name: OperationName) =>
  // SAFETY: `slicedHandlers` satisfies SlicedHandler<K> for every name in it, and runOperation gives the handler that name's own checked input.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- TypeScript cannot relate a name chosen at runtime to its own handler's input.
  (slicedHandlers as Partial<Record<OperationName, AnySlicedHandler>>)[name];

const isOperationName = (name: string): name is OperationName => Object.hasOwn(handlers, name);

const answered = (
  answer: ReturnType<AnyHandler>,
): Effect.Effect<AnyOperationSuccess, AnyOperationError> =>
  Effect.isEffect(answer) ? answer : Effect.succeed(answer);

export const runOperation: (
  name: string,
  given: Parameters<typeof checkInput>[1],
) => Effect.Effect<AnyOperationSuccess, AnyOperationError | DomainError, Books> = Effect.fnUntraced(
  function* runOperation(name, given) {
    if (!isOperationEnabled(name)) {
      return yield* new InvalidRequest({ message: "Purchases is frozen and unavailable." });
    }
    const books = yield* Books;
    const operation = availableCatalog()[name];
    if (operation === undefined || !isOperationName(name)) {
      return yield* Effect.die(`No operation ${name}`);
    }
    const handler = handlerOf(name);
    const input = yield* checkInput(operation, given);
    if (!inOneBook(operation)) {
      return yield* answered(handler(books, input));
    }
    const { book: named, ...rest } = input;
    const bookId = Predicate.isString(named) && named !== DEFAULT_BOOK ? named : undefined;
    const book = yield* books.open(bookId);
    if (operation.network === true || operation.opensOwnWrites === true) {
      return yield* answered(handler(book, rest, books));
    }
    const sliced = slicedHandlerOf(name);
    if (sliced !== undefined) {
      return yield* runInSlices(books, book, (writer) => sliced(writer, rest));
    }
    if (name === "undo" || name === "redo") {
      return yield* inTurn(books, book.id, (current) =>
        Effect.try({ try: () => handler(current, rest), catch: failure }),
      ).pipe(Effect.flatMap(answered));
    }
    return yield* runInBook(books, book, operation.readonly, (current) =>
      handler(current, rest),
    ).pipe(Effect.flatMap(answered));
  },
);
