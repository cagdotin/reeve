import { addDays, today } from "@reeve/contract/rules";
import { Effect, Logger } from "effect";
import { DatabaseSync } from "node:sqlite";
import { inspect } from "node:util";
import { beforeEach, describe, expect, it } from "@effect/vitest";
import { beforeSettling } from "./before-settling.ts";
import { line, startFakeBank, TEST_APP, TEST_KEY } from "./fake-enable-banking.ts";
import type { FakeBank } from "./fake-enable-banking.ts";
import { scratch, inBook, present } from "./helpers.ts";
import type { BookInput, OperationFailure, Scratch } from "./helpers.ts";

let s: Scratch;

let book: string;

let file: string;

let checking: string;

let food: string;

let bills: string;

const call = inBook(
  () => s,
  () => book,
);

const TODAY = today();

const REDIRECT = "https://localhost/reeve";

beforeEach(() =>
  Effect.gen(function* setUp() {
    reported.length = 0;
    s = yield* scratch.pipe(Effect.provide(logs));
    ({ id: book, file } = yield* s.call("create_book", { name: "Test" }));
    checking = (yield* call("create_account", { name: "Checking" })).id;
    const [group] = yield* call("list_categories");
    const named = (name: string) => present(present(group).categories.find((c) => c.name === name));
    food = named("Food").id;
    bills = named("Bills").id;
  }),
);

const applyByItself = () => call("update_book", { autoApplyReceipts: true });

const spend = (amount = 1000, input: Partial<BookInput<"create_transaction">> = {}) =>
  call("create_transaction", {
    account: checking,
    date: TODAY,
    amount: -amount,
    payee: "Grocer",
    ...input,
  });

const receiptOf = (
  total = 1000,
  input: Partial<BookInput<"create_receipt">> = {},
): BookInput<"create_receipt"> => ({
  date: TODAY,
  payee: "Grocer",
  total,
  lines: [
    { text: "Apples", lineTotal: total - 300, budgetCategoryId: food },
    { text: "Lamp oil", lineTotal: 300, budgetCategoryId: bills },
  ],
  ...input,
});

const add = Effect.fnUntraced(function* add(
  total?: number,
  input: Partial<BookInput<"create_receipt">> = {},
) {
  return (yield* call("create_receipt", receiptOf(total, input))).receipt;
});

const get = (id: string) => call("get_receipt", { id });

const paidBy = Effect.fnUntraced(function* paidBy(id: string) {
  return (yield* get(id)).payments.map((payment) => payment.transactionId);
});

const changeLine = (
  id: string,
  lineId: string,
  change: Omit<NonNullable<BookInput<"update_receipt">["lines"]>[number], "id">,
) => call("update_receipt", { id, lines: [{ id: lineId, ...change }] });

const unlink = (receipt: string, transaction: string) =>
  call("unlink_receipt_payment", { receipt, transaction });

const refusals = () => tablesOf("receipt_refusals")[0];

const payeeNamed = Effect.fnUntraced(function* payeeNamed(name: string) {
  return present((yield* call("list_payees")).find((each) => each.name === name)).id;
});

const sureSuggestions = Effect.fnUntraced(function* sureSuggestions(id: string) {
  return (yield* call("suggest_receipt_matches", { id })).map((each) => [
    each.transactionId,
    each.sure,
  ]);
});

const register = Effect.fnUntraced(function* register() {
  return (yield* call("list_transactions", { account: checking })).rows;
});

const importRow = (row: Partial<NonNullable<BookInput<"import_transactions">["rows"]>[number]>) =>
  call("import_transactions", {
    account: checking,
    rows: [{ date: TODAY, amount: -1000, payee: "Grocer", ...row }],
  });

const reported: string[] = [];

const logs = Logger.layer([
  Logger.make(({ message }) => {
    reported.push(inspect(message));
  }),
]);

const failOn = (statement: string) => {
  const client = new DatabaseSync(file);
  client.exec(
    `CREATE TRIGGER broken BEFORE ${statement} BEGIN SELECT RAISE(ABORT, 'broken on purpose'); END`,
  );
  client.close();
};

const schedule = () =>
  call("create_schedule", {
    name: "Weekly box",
    account: checking,
    payee: "Grocer",
    amount: -1000,
    date: TODAY,
    frequency: "monthly",
    postsTransaction: true,
  });

const fetchFromBank = Effect.fnUntraced(function* fetchFromBank(fake: FakeBank) {
  yield* s.call("set_bank_credentials", {
    applicationId: TEST_APP,
    key: TEST_KEY,
    redirectUrl: REDIRECT,
  });
  fake.sessionAccounts = [
    { uid: "giro-1", name: "Giro", lines: [line("line-1", TODAY, -1000, "Grocer")] },
  ];
  const { url } = yield* call("begin_bank_link", { bank: "Erste Bank", country: "AT" });
  const state = new URL(url).searchParams.get("state");
  const connection = yield* call("complete_bank_link", {
    redirectUrl: `${REDIRECT}?code=good-code&state=${state}`,
  });
  yield* call("link_bank_account", {
    connection: connection.id,
    providerAccount: "giro-1",
    account: checking,
    historyStart: addDays(TODAY, -10),
  });
  return yield* call("sync_bank_accounts");
});

const arrivals: readonly (readonly [
  string,
  {
    readonly before?: () => Effect.Effect<unknown, OperationFailure>;
    readonly write: () => Effect.Effect<unknown, OperationFailure>;
  },
])[] = [
  ["create_transaction", { write: () => spend() }],
  [
    "create_journal_entry",
    {
      write: () =>
        call("create_journal_entry", {
          date: TODAY,
          payee: "Grocer",
          postings: [
            { account: checking, amount: -1000 },
            { account: food, amount: 1000 },
          ],
        }),
    },
  ],
  ["import_transactions", { write: () => importRow({}) }],
  [
    "import_transactions without reconciling",
    {
      write: () =>
        call("import_transactions", {
          account: checking,
          reconcile: false,
          rows: [{ date: TODAY, amount: -1000, payee: "Grocer" }],
        }),
    },
  ],
  ["run_schedules", { before: schedule, write: () => call("run_schedules") }],
  [
    "post_schedule_transaction",
    {
      before: schedule,
      write: Effect.fnUntraced(function* post() {
        const [due] = yield* call("list_schedules");
        return yield* call("post_schedule_transaction", { id: present(due).id });
      }),
    },
  ],
];

describe("a receipt that waits for its transaction", () => {
  beforeEach(applyByItself);

  it.effect.each(arrivals)(
    "is matched and applied by %s, in the same undo step",
    ([_, { before, write }]) =>
      Effect.gen(function* isMatchedAndAppliedBy() {
        yield* before?.() ?? Effect.void;
        const { id } = yield* add();
        expect((yield* get(id)).status.matched).toBe(false);
        yield* write();
        const settled = yield* get(id);
        expect(settled.status).toMatchObject({ matched: true, applied: true });
        expect(settled.autoApplied).toBe(true);
        yield* call("undo");
        expect(yield* register(), "the transaction went with one undo").toEqual([]);
        expect((yield* get(id)).payments).toEqual([]);
        yield* call("redo");
        expect((yield* get(id)).status).toMatchObject({ matched: true, applied: true });
      }),
  );

  it.effect("is matched when the transaction is duplicated onto its day", () =>
    Effect.gen(function* isMatchedWhenTheTransactionIs() {
      const original = yield* spend();
      const taken = yield* add();
      expect(yield* paidBy(taken.id)).toEqual([original.id]);
      const waiting = yield* add(1000, { date: addDays(TODAY, -1) });
      const [copy] = yield* call("duplicate_transactions", { ids: [original.id] });
      expect(yield* paidBy(waiting.id)).toEqual([present(copy).id]);
    }),
  );

  it.effect("is matched when a file says whose the transaction entered by hand is", () =>
    Effect.gen(function* isMatchedWhenAFileSays() {
      const { id: entered } = yield* spend(1000, { payee: null });
      const { id } = yield* add();
      expect(yield* paidBy(id)).toEqual([]);
      expect((yield* importRow({})).updated).toEqual([entered]);
      expect(yield* paidBy(id)).toEqual([entered]);
    }),
  );

  it.effect("is matched when its transaction is corrected, one or several at once", () =>
    Effect.gen(function* isMatchedWhenItsTransactionIs() {
      const one = yield* spend(900);
      const a = yield* add(1000);
      yield* call("update_transaction", { id: one.id, account: checking, amount: -1000 });
      expect(yield* paidBy(a.id)).toEqual([one.id]);
      const two = yield* spend(2000, { payee: "Nobody" });
      const b = yield* add(2000);
      yield* call("update_transactions", { ids: [two.id], payee: "Grocer" });
      expect(yield* paidBy(b.id)).toEqual([two.id]);
    }),
  );

  it.effect("is matched when a merge gives the transaction its payee", () =>
    Effect.gen(function* isMatchedWhenAMergeGives() {
      const keep = yield* spend(1000, { payee: null });
      const { id } = yield* add();
      const drop = yield* spend(1000, { date: addDays(TODAY, -30) });
      yield* call("merge_transactions", { keep: keep.id, drop: drop.id });
      expect(yield* paidBy(id)).toEqual([keep.id]);
    }),
  );

  it.effect("is matched when a merge leaves one of two transactions that fit", () =>
    Effect.gen(function* isMatchedWhenAMergeLeaves() {
      const keep = yield* spend();
      const drop = yield* spend();
      const { id } = yield* add();
      expect(yield* paidBy(id)).toEqual([]);
      const merged = yield* call("merge_transactions", { keep: keep.id, drop: drop.id });
      expect(yield* paidBy(id)).toEqual([keep.id]);
      expect(merged.postings, "the answer shows the split").toHaveLength(3);
    }),
  );

  it.effect.each([
    [
      "merging its payee into the store",
      (payee: string) =>
        Effect.gen(function* mergeIntoStore() {
          const grocer = present(
            (yield* call("list_payees")).find((each) => each.name === "Grocer"),
          );
          yield* call("merge_payees", { target: grocer.id, merge: [payee] });
        }),
    ],
    [
      "merging the store into its payee under the store's name",
      (payee: string) =>
        Effect.gen(function* mergeUnderTheName() {
          const other = yield* call("create_payee", { name: "Corner" });
          yield* call("merge_payees", {
            target: payee,
            merge: [other.id],
            name: "Grocer North",
          });
        }),
    ],
    [
      "renaming its payee",
      (payee: string) => call("update_payee", { id: payee, name: "Grocer North" }),
    ],
    [
      "a rule that sets its payee",
      (payee: string) =>
        Effect.gen(function* applyRenamingRule() {
          const grocer = present(
            (yield* call("list_payees")).find((each) => each.name === "Grocer"),
          );
          yield* call("apply_rules", {
            conditions: [{ field: "payee", op: "is", value: payee }],
            actions: [{ op: "set", field: "payee", value: grocer.id }],
          });
        }),
    ],
  ] as const)("is matched and applied by %s, in the same undo step", ([_, write]) =>
    Effect.gen(function* isMatchedAndAppliedByAName() {
      const tx = yield* spend(1000, { payee: "XQ 77" });
      const { id } = yield* add();
      expect(yield* paidBy(id)).toEqual([]);
      yield* write(present(tx.payeeId));
      expect(yield* paidBy(id)).toEqual([tx.id]);
      expect((yield* get(id)).status.applied).toBe(true);
      yield* call("undo");
      expect(yield* paidBy(id)).toEqual([]);
      expect(yield* call("get_transaction", { id: tx.id })).toEqual(tx);
    }),
  );

  it.effect("is not matched because only its own store was merged", () =>
    Effect.gen(function* isNotMatchedBecauseOnlyIts() {
      const tx = yield* spend(1000, { payee: "XQ 77" });
      const { id, payeeId } = yield* add();
      yield* call("merge_payees", { target: present(tx.payeeId), merge: [present(payeeId)] });
      expect(yield* paidBy(id)).toEqual([]);
    }),
  );

  it.effect("is applied once its lines come to the total, one added at a time", () =>
    Effect.gen(function* isAppliedOnceItsLinesCome() {
      const tx = yield* spend(1000, { category: food });
      const { id } = yield* add(1000, { lines: [] });
      const lineOf = (text: string, lineTotal: number, budgetCategoryId: string) =>
        call("update_receipt", { id, lines: [{ text, lineTotal, budgetCategoryId }] });
      yield* lineOf("Apples", 700, food);
      expect((yield* lineOf("Lamp oil", 300, bills)).autoApplied).toBe(true);
      const { postings } = yield* call("get_transaction", { id: tx.id });
      expect(postings.map(({ amount }) => amount)).toEqual([-1000, 700, 300]);
    }),
  );

  it.effect("is linked and applied by one edit of its header and lines, undone in one step", () =>
    Effect.gen(function* isLinkedAndAppliedByOneEdit() {
      const tx = yield* spend(1000, { category: food });
      const before = yield* add(900, { lines: [{ text: "Apples", lineTotal: 700 }] });
      expect(before.payments).toEqual([]);
      const edited = yield* call("update_receipt", {
        id: before.id,
        total: 1000,
        lines: [
          { id: present(before.lines[0]).id, budgetCategoryId: food },
          { text: "Lamp oil", lineTotal: 300, budgetCategoryId: bills },
        ],
      });
      expect(edited).toMatchObject({ autoApplied: true, payments: [{ transactionId: tx.id }] });
      const { postings } = yield* call("get_transaction", { id: tx.id });
      expect(postings.map(({ amount }) => amount)).toEqual([-1000, 700, 300]);
      yield* call("undo");
      expect(yield* get(before.id)).toEqual(before);
      expect(yield* call("get_transaction", { id: tx.id })).toEqual(tx);
    }),
  );

  it.effect("is not matched by a preview or a dry run of an import", () =>
    Effect.gen(function* isNotMatchedByAPreview() {
      const { id } = yield* add();
      const content = `Date,Payee,Amount\n${TODAY},Grocer,-10.00\n`;
      const preview = yield* call("preview_import", {
        account: checking,
        fileName: "bank.csv",
        content,
      });
      expect(preview.rows).toMatchObject([{ amount: -1000, status: "new" }]);
      const dry = yield* call("import_transactions", {
        account: checking,
        dryRun: true,
        rows: [{ date: TODAY, amount: -1000, payee: "Grocer" }],
      });
      expect(dry.rows).toMatchObject([{ status: "new" }]);
      expect(yield* paidBy(id)).toEqual([]);
      expect(yield* register()).toEqual([]);
      const tx = yield* beforeSettling(file, spend());
      const again = yield* call("import_transactions", {
        account: checking,
        dryRun: true,
        rows: [{ date: TODAY, amount: -1000, payee: "Grocer", importedId: "line-1" }],
      });
      expect(again.updated).toEqual([tx.id]);
      expect(yield* paidBy(id)).toEqual([]);
    }),
  );

  it.effect("shows in the transaction the write returns", () =>
    Effect.gen(function* showsInTheTransactionTheWrite() {
      yield* add();
      const { postings } = yield* spend();
      expect(postings.map(({ accountId, amount }) => [accountId, amount])).toEqual([
        [checking, -1000],
        [food, 700],
        [bills, 300],
      ]);
    }),
  );

  it.effect("is applied once its lines are complete", () =>
    Effect.gen(function* isAppliedOnceItsLinesAre() {
      const { id } = yield* add(1000, { lines: [{ text: "Mystery", lineTotal: 1000 }] });
      const tx = yield* spend();
      const linked = yield* get(id);
      expect(yield* paidBy(id)).toEqual([tx.id]);
      expect(linked.status.applied).toBe(false);
      const edited = yield* call("update_receipt", {
        id,
        lines: [{ id: present(linked.lines[0]).id, budgetCategoryId: food }],
      });
      expect(edited.status.applied).toBe(true);
    }),
  );
});

describe("a receipt that waits for the bank", () => {
  let fake: FakeBank;

  beforeEach(() =>
    Effect.gen(function* setUpBank() {
      fake = yield* startFakeBank;
    }),
  );

  beforeEach(applyByItself);

  it.effect("is matched and applied by a bank sync, in the same undo step", () =>
    Effect.gen(function* isMatchedByABankSync() {
      const { id } = yield* add();
      expect(yield* fetchFromBank(fake)).toMatchObject([{ status: "ok", added: 1 }]);
      expect((yield* get(id)).status).toMatchObject({ matched: true, applied: true });
      yield* call("undo");
      expect(yield* register()).toEqual([]);
      expect((yield* get(id)).payments).toEqual([]);
    }),
  );
});

describe("a receipt whose transaction is already there", () => {
  beforeEach(applyByItself);

  it.effect("comes back from create_receipt matched and applied, in one undo step", () =>
    Effect.gen(function* comesBackFromCreateReceiptMatched() {
      const tx = yield* spend();
      const created = yield* call("create_receipt", receiptOf());
      expect(created.receipt.status).toMatchObject({ matched: true, applied: true });
      expect(created.receipt.payments).toMatchObject([{ transactionId: tx.id, applied: true }]);
      expect(created.suggestions).toEqual([]);
      yield* call("undo");
      expect(yield* call("get_transaction", { id: tx.id })).toEqual(tx);
    }),
  );

  it.effect("keeps its categories when the transaction already had the right one", () =>
    Effect.gen(function* keepsItsCategoriesWhenTheTransaction() {
      const kind = yield* call("create_item_category", { name: "Fruit", budgetCategoryId: food });
      const tx = yield* spend(1000, { category: food });
      const { id } = yield* add(1000, {
        lines: [{ text: "Apples", lineTotal: 1000, itemCategoryId: kind.id }],
      });
      yield* call("update_item_category", { id: kind.id, budgetCategoryId: bills });
      expect((yield* get(id)).status.applied).toBe(true);
      const { postings } = yield* call("get_transaction", { id: tx.id });
      expect(postings.map(({ accountId }) => accountId)).toEqual([checking, food]);
    }),
  );
});

describe("a match that is not sure", () => {
  beforeEach(applyByItself);

  it.effect("is left when two transactions fit", () =>
    Effect.gen(function* isLeftWhenTwoTransactionsFit() {
      yield* spend();
      yield* spend(1000, { date: addDays(TODAY, -1) });
      const { id } = yield* add();
      expect(yield* paidBy(id)).toEqual([]);
    }),
  );

  it.effect("is left when another waiting receipt wants it, also one with a second choice", () =>
    Effect.gen(function* isLeftWhenAnotherWaitingReceipt() {
      const early = yield* add(1000, { date: addDays(TODAY, -3) });
      const middle = yield* add(1000, { date: addDays(TODAY, -2) });
      yield* importRow({ date: addDays(TODAY, -3) });
      expect(yield* paidBy(early.id)).toEqual([]);
      expect(yield* paidBy(middle.id)).toEqual([]);
      yield* importRow({ date: addDays(TODAY, 1) });
      expect(yield* paidBy(early.id)).toEqual([]);
      expect(yield* paidBy(middle.id)).toEqual([]);
      const asked = yield* call("auto_match_receipts");
      expect(asked.linked).toEqual([]);
      expect(asked.ambiguous).toHaveLength(2);
    }),
  );

  it.effect("is linked but not applied over a split made by hand", () =>
    Effect.gen(function* isLinkedButNotAppliedOver() {
      const { id } = yield* add();
      const tx = yield* spend(1000, {
        splits: [
          { category: bills, amount: -500, memo: "for a friend" },
          { category: food, amount: -500 },
        ],
      });
      expect((yield* get(id)).status).toMatchObject({ matched: true, applied: false });
      expect(tx.postings.map(({ amount }) => amount)).toEqual([-1000, 500, 500]);
    }),
  );
});

describe("a receipt unlinked by hand", () => {
  const unlinked = Effect.fnUntraced(function* unlinked(
    input: Partial<BookInput<"create_transaction">> = {},
  ) {
    const tx = yield* spend(1000, input);
    const receipt = yield* add();
    if (receipt.payments.length === 0) {
      yield* call("link_receipt_payment", { receipt: receipt.id, transaction: tx.id });
    }
    const answer = yield* unlink(receipt.id, tx.id);
    expect(answer.payments, "not linked again in the same step").toEqual([]);
    return { tx, receipt };
  });

  type Refused = Effect.Success<ReturnType<typeof unlinked>>;

  const writes: readonly (readonly [
    string,
    Partial<BookInput<"create_transaction">>,
    (refused: Refused) => Effect.Effect<unknown, OperationFailure>,
  ])[] = [
    [
      "the bank line of its transaction arrives",
      { payee: null },
      ({ tx }) =>
        Effect.gen(function* bankLineArrives() {
          expect((yield* importRow({ importedId: "line-1" })).updated).toEqual([tx.id]);
        }),
    ],
    [
      "a file marks its transaction cleared",
      {},
      ({ tx }) =>
        Effect.gen(function* fileMarksItCleared() {
          expect((yield* importRow({ cleared: true })).updated).toEqual([tx.id]);
        }),
    ],
    [
      "its transaction's payee is renamed",
      { payee: "XQ 77" },
      ({ tx }) => call("update_payee", { id: present(tx.payeeId), name: "Grocer North" }),
    ],
    [
      "its transaction's payee is merged into the store",
      { payee: "XQ 77" },
      ({ tx }) =>
        Effect.gen(function* mergeIntoTheStore() {
          const target = yield* payeeNamed("Grocer");
          yield* call("merge_payees", { target, merge: [present(tx.payeeId)] });
        }),
    ],
    [
      "a rule sets its transaction's payee",
      { payee: "XQ 77" },
      ({ tx }) =>
        Effect.gen(function* ruleSetsThePayee() {
          const value = yield* payeeNamed("Grocer");
          const ruled = yield* call("apply_rules", {
            ids: [tx.id],
            actions: [{ op: "set", field: "payee", value }],
          });
          expect(ruled.updated).toHaveLength(1);
        }),
    ],
    [
      "its transaction is edited",
      {},
      ({ tx }) =>
        call("update_transaction", { id: tx.id, payee: "Grocer", date: addDays(TODAY, 1) }),
    ],
    [
      "a line of it is edited",
      {},
      ({ receipt }) =>
        changeLine(receipt.id, present(receipt.lines[0]).id, { budgetCategoryId: bills }),
    ],
    [
      "it gets a new date",
      {},
      ({ receipt }) => call("update_receipt", { id: receipt.id, date: addDays(TODAY, -1) }),
    ],
    [
      "it gets a new store",
      {},
      ({ receipt }) => call("update_receipt", { id: receipt.id, payee: "Grocer North" }),
    ],
    [
      "it and its transaction get a new total",
      {},
      ({ tx, receipt }) =>
        Effect.gen(function* newTotal() {
          yield* call("update_transaction", { id: tx.id, account: checking, amount: -2000 });
          yield* call("update_receipt", { id: receipt.id, total: 2000 });
        }),
    ],
    ["auto_match_receipts runs", {}, () => call("auto_match_receipts")],
  ];

  it.effect.each(writes)(
    "stays so when %s, and its transaction is not split",
    ([_, input, write]) =>
      Effect.gen(function* staysSoWhen() {
        const refused = yield* unlinked(input);
        yield* applyByItself();
        const { id } = refused.receipt;
        yield* write(refused);
        expect(yield* paidBy(id)).toEqual([]);
        const { postings } = yield* call("get_transaction", { id: refused.tx.id });
        expect(postings).toHaveLength(2);
        expect(yield* sureSuggestions(id), "still offered, never as sure").toEqual([
          [refused.tx.id, false],
        ]);
      }),
  );

  it.effect("says why its transaction is not sure, and the transaction is free for another", () =>
    Effect.gen(function* saysWhyItsTransactionIsNot() {
      const { tx, receipt } = yield* unlinked();
      const [offered] = yield* call("suggest_receipt_matches", { id: receipt.id });
      expect(present(offered).reasons).toContain("ruled out by hand");
      const other = yield* add(1000, { date: addDays(TODAY, -1) });
      expect(yield* paidBy(other.id)).toEqual([tx.id]);
    }),
  );

  it.effect("is matched with another transaction, also by a new total", () =>
    Effect.gen(function* isMatchedWithAnotherTransactionAlso() {
      const one = yield* unlinked();
      const same = yield* spend(1000, { date: addDays(TODAY, 1) });
      expect(yield* paidBy(one.receipt.id)).toEqual([same.id]);
      yield* unlink(one.receipt.id, same.id);
      const dearer = yield* spend(2000);
      yield* call("update_receipt", { id: one.receipt.id, total: 2000 });
      expect(yield* paidBy(one.receipt.id)).toEqual([dearer.id]);
    }),
  );

  it.effect.each(["link_receipt_payment", "apply_receipt_to_transaction"] as const)(
    "is no longer refused once a person links it with %s",
    (how) =>
      Effect.gen(function* isNoLongerRefusedOnceA() {
        const { tx, receipt } = yield* unlinked();
        expect(refusals()).toMatchObject([{ receipt_id: receipt.id, transaction_id: tx.id }]);
        yield* how === "link_receipt_payment"
          ? call(how, { receipt: receipt.id, transaction: tx.id })
          : call(how, { id: receipt.id, transaction: tx.id });
        expect(yield* paidBy(receipt.id)).toEqual([tx.id]);
        expect(refusals()).toEqual([]);
      }),
  );

  it.effect("is refused a suggestion that was never linked, and keeps it refused", () =>
    Effect.gen(function* isRefusedASuggestionThatWas() {
      const tx = yield* spend(1000, { payee: "XQ 77" });
      const { id } = yield* add();
      yield* unlink(id, tx.id);
      const [offered] = yield* call("suggest_receipt_matches", { id });
      expect(offered).toMatchObject({ transactionId: tx.id, refused: true, sure: false });
      yield* call("update_payee", { id: present(tx.payeeId), name: "Grocer North" });
      expect(yield* paidBy(id)).toEqual([]);
    }),
  );

  it.effect("is linked again, and no longer refused, when the unlink is undone", () =>
    Effect.gen(function* isLinkedAgainAndNoLonger() {
      const { tx, receipt } = yield* unlinked();
      yield* call("undo");
      expect(yield* paidBy(receipt.id)).toEqual([tx.id]);
      expect(refusals()).toEqual([]);
      yield* call("redo");
      expect(yield* paidBy(receipt.id)).toEqual([]);
      expect(yield* sureSuggestions(receipt.id)).toEqual([[tx.id, false]]);
    }),
  );

  it.effect("keeps its refusal through the undo of a deletion of either", () =>
    Effect.gen(function* keepsItsRefusalThroughTheUndo() {
      const { tx, receipt } = yield* unlinked();
      const before = refusals();
      yield* call("delete_transactions", { ids: [tx.id] });
      expect(refusals()).toEqual([]);
      yield* call("undo");
      expect(refusals()).toEqual(before);
      yield* call("delete_receipt", { id: receipt.id });
      expect(refusals()).toEqual([]);
      yield* call("undo");
      expect(refusals()).toEqual(before);
    }),
  );

  it.effect("stays so when its transaction is merged into the bank's copy", () =>
    Effect.gen(function* staysSoWhenItsTransactionIs() {
      const { tx, receipt } = yield* unlinked();
      const copy = yield* beforeSettling(file, spend());
      yield* call("merge_transactions", { keep: copy.id, drop: tx.id });
      expect(yield* paidBy(receipt.id)).toEqual([]);
      expect(yield* sureSuggestions(receipt.id)).toEqual([[copy.id, false]]);
      yield* call("undo");
      expect(refusals()).toMatchObject([{ transaction_id: tx.id }]);
    }),
  );

  it.effect("stays so when both copies of its transaction were refused", () =>
    Effect.gen(function* staysSoWhenBothCopiesOf() {
      const { tx, receipt } = yield* unlinked();
      const copy = yield* spend();
      expect(yield* paidBy(receipt.id)).toEqual([copy.id]);
      yield* unlink(receipt.id, copy.id);
      yield* call("merge_transactions", { keep: copy.id, drop: tx.id });
      expect(refusals()).toMatchObject([{ receipt_id: receipt.id, transaction_id: copy.id }]);
      expect(yield* paidBy(receipt.id)).toEqual([]);
    }),
  );

  it.effect.each(["kept", "dropped"] as const)(
    "is linked after a merge when it is linked to the %s copy",
    (linked) =>
      Effect.gen(function* isLinkedAfterAMergeWhen() {
        const { tx, receipt } = yield* unlinked();
        const copy = yield* spend();
        expect(yield* paidBy(receipt.id)).toEqual([copy.id]);
        const [keep, drop] = linked === "kept" ? [copy, tx] : [tx, copy];
        yield* call("merge_transactions", { keep: keep.id, drop: drop.id });
        expect(yield* paidBy(receipt.id)).toEqual([keep.id]);
        expect(refusals()).toEqual([]);
      }),
  );

  it.effect("stays so in a book restored from an export", () =>
    Effect.gen(function* staysSoInABookRestored() {
      const { tx, receipt } = yield* unlinked();
      const folder = yield* s.files.makeTempDirectoryScoped();
      const backup = yield* call("export_book", { path: s.path.join(folder, "book.sqlite") });
      const restored = yield* s.call("restore_book", { path: backup.path, name: "Restored" });
      const matched = yield* s.call("auto_match_receipts", { book: restored.id });
      expect(matched).toEqual({ linked: [], ambiguous: [], unmatched: [receipt.id] });
      const offered = yield* s.call("suggest_receipt_matches", {
        book: restored.id,
        id: receipt.id,
      });
      expect(offered).toMatchObject([{ transactionId: tx.id, sure: false }]);
    }),
  );

  it.effect("does not rewrite a split made by hand on the next transaction it is linked to", () =>
    Effect.gen(function* doesNotRewriteASplitMade() {
      yield* applyByItself();
      const { receipt } = yield* unlinked();
      yield* changeLine(receipt.id, present(receipt.lines[0]).id, { lineTotal: 600 });
      const splits = [
        { category: bills, amount: -500 },
        { category: food, amount: -500 },
      ];
      const other = yield* spend(1000, { payee: "Someone", splits });
      yield* call("link_receipt_payment", { receipt: receipt.id, transaction: other.id });
      yield* changeLine(receipt.id, present(receipt.lines[0]).id, { lineTotal: 700 });
      expect((yield* get(receipt.id)).status).toMatchObject({ balanced: true, matched: true });
      expect(yield* call("get_transaction", { id: other.id })).toEqual(other);
    }),
  );
});

const tablesOf = (...tables: readonly string[]) => {
  const client = new DatabaseSync(file);
  try {
    return tables.map((table) =>
      client.prepare(`SELECT rowid, * FROM ${table} ORDER BY rowid`).all(),
    );
  } finally {
    client.close();
  }
};

const ledger = () => tablesOf("transactions", "postings", "accounts", "payees", "rules");

describe("with autoApplyReceipts off, as it is at first", () => {
  it.effect("a receipt is linked when it comes after its transaction, which stays the same", () =>
    Effect.gen(function* aReceiptIsLinkedWhenIt() {
      expect((yield* call("get_book")).settings.autoApplyReceipts).toBe(false);
      const tx = yield* spend(1000, { category: food });
      const before = ledger();
      const { receipt } = yield* call("create_receipt", receiptOf());
      expect(receipt.status).toMatchObject({ balanced: true, matched: true, applied: false });
      expect(yield* paidBy(receipt.id)).toEqual([tx.id]);
      yield* changeLine(receipt.id, present(receipt.lines[0]).id, { budgetCategoryId: bills });
      yield* call("update_receipt", { id: receipt.id, notes: "weekly shop" });
      expect(ledger()).toEqual(before);
    }),
  );

  it.effect("auto_match_receipts links and changes no transaction", () =>
    Effect.gen(function* autoMatchReceiptsLinksAndChanges() {
      const { id } = yield* add();
      yield* beforeSettling(file, spend());
      const before = ledger();
      expect((yield* call("auto_match_receipts")).linked).toMatchObject([{ receiptId: id }]);
      expect(ledger()).toEqual(before);
    }),
  );

  it.effect("an arriving transaction is the one it would be without a receipt", () =>
    Effect.gen(function* anArrivingTransactionIsTheOne() {
      const plain = yield* spend(1000, { date: addDays(TODAY, -30) });
      const { id } = yield* add();
      const tx = yield* spend();
      expect(yield* paidBy(id)).toEqual([tx.id]);
      const postings = ({ postings: lines }: typeof tx) =>
        lines.map(({ id: _, ...posting }) => posting);
      expect(postings(tx)).toEqual(postings(plain));
      yield* call("undo");
      const [only, ...others] = yield* register();
      expect([present(only).transactionId, others]).toEqual([plain.id, []]);
      expect(yield* paidBy(id)).toEqual([]);
    }),
  );
});

describe("receipts and transactions from before settling existed, none linked", () => {
  const older = Effect.fnUntraced(function* older() {
    const milk = yield* call("create_product", { name: "Milk" });
    const { id, lines } = yield* add(1000, {
      lines: [{ text: "MILK 1L", lineTotal: 1000, productId: milk.id }],
    });
    yield* call("assign_line_product", {
      line: present(lines[0]).id,
      productId: milk.id,
      remember: true,
    });
    yield* add(4200, { payee: "Someone", lines: [] });
    const tx = yield* beforeSettling(file, spend());
    expect(yield* paidBy(id)).toEqual([]);
    return { id, line: present(lines[0]).id, tx };
  });

  it.effect("stay as they are when a transaction is typed in or a line is edited", () =>
    Effect.gen(function* stayAsTheyAreWhenOther() {
      const old = yield* older();
      const before = yield* get(old.id);
      const products = tablesOf("products", "product_aliases");
      yield* spend(5300, { payee: "Someone" });
      expect(yield* get(old.id)).toEqual(before);
      yield* call("update_receipt", {
        id: old.id,
        lines: [{ id: old.line, notes: "for the cake" }],
      });
      expect(yield* paidBy(old.id)).toEqual([]);
      expect(tablesOf("products", "product_aliases")).toEqual(products);
    }),
  );

  it.effect("are linked by the next import, and no transaction they had changes", () =>
    Effect.gen(function* areLinkedByTheNextImport() {
      const old = yield* older();
      const before = yield* call("get_transaction", { id: old.tx.id });
      yield* importRow({ amount: -3100, payee: "Someone" });
      expect(yield* paidBy(old.id)).toEqual([old.tx.id]);
      expect(yield* call("get_transaction", { id: old.tx.id })).toEqual(before);
    }),
  );

  it.effect("are linked by an import that brings nothing new", () =>
    Effect.gen(function* areLinkedByAnImportThatBrings() {
      yield* importRow({ amount: -3100, payee: "Someone" });
      const old = yield* older();
      const { added } = yield* importRow({ amount: -3100, payee: "Someone" });
      expect(added).toEqual([]);
      expect(yield* paidBy(old.id)).toEqual([old.tx.id]);
    }),
  );

  it.effect("are linked by a corrected date, and no transaction changes", () =>
    Effect.gen(function* areLinkedByACorrectedDate() {
      const old = yield* older();
      const before = ledger();
      yield* call("update_receipt", { id: old.id, date: addDays(TODAY, -1) });
      expect(yield* paidBy(old.id)).toEqual([old.tx.id]);
      expect(ledger()).toEqual(before);
    }),
  );

  it.effect("are linked when asked, and no transaction changes", () =>
    Effect.gen(function* areLinkedWhenAskedAndNo() {
      const old = yield* older();
      const before = ledger();
      expect(yield* call("auto_match_receipts")).toMatchObject({
        linked: [{ receiptId: old.id, transactionId: old.tx.id, amount: 1000 }],
        ambiguous: [],
      });
      expect(ledger()).toEqual(before);
    }),
  );
});

const halves = () => [
  { category: bills, amount: -500 },
  { category: food, amount: -500 },
];

const splitByHand = (id: string) =>
  call("update_transaction", { id, account: checking, splits: halves() });

describe("a transaction that a receipt split by itself", () => {
  beforeEach(applyByItself);

  const splitByReceipt = Effect.fnUntraced(function* splitByReceipt() {
    const tx = yield* spend();
    const receipt = yield* add();
    expect(receipt).toMatchObject({ autoApplied: true, status: { applied: true } });
    const apples = present(receipt.lines[0]).id;
    return { tx, id: receipt.id, apples, lamp: present(receipt.lines[1]).id };
  });

  type Split = Effect.Success<ReturnType<typeof splitByReceipt>>;

  const amountsOf = Effect.fnUntraced(function* amountsOf(id: string) {
    const { postings } = yield* call("get_transaction", { id });
    return postings.map(({ accountId, amount }) => [accountId, amount]);
  });

  const byHand: readonly (readonly [
    string,
    (split: Split) => Effect.Effect<string, OperationFailure>,
  ])[] = [
    [
      "split by hand while the receipt does not add up",
      ({ tx, id, apples }) =>
        Effect.gen(function* splitWhileUnbalanced() {
          yield* changeLine(id, apples, { lineTotal: 600 });
          yield* splitByHand(tx.id);
          return tx.id;
        }),
    ],
    [
      "split by hand before the setting is turned off and on",
      ({ tx, id, apples }) =>
        Effect.gen(function* splitBeforeTheSettingIsOff() {
          yield* splitByHand(tx.id);
          yield* call("update_book", { autoApplyReceipts: false });
          yield* changeLine(id, apples, { lineTotal: 600 });
          yield* applyByItself();
          return tx.id;
        }),
    ],
    [
      "merged into one split by hand",
      ({ tx, id, apples }) =>
        Effect.gen(function* mergeIntoOneSplitByHand() {
          yield* changeLine(id, apples, { lineTotal: 600 });
          const other = yield* spend(1000, { splits: halves() });
          yield* call("merge_transactions", { keep: other.id, drop: tx.id });
          return other.id;
        }),
    ],
    [
      "given one category by hand while the receipt does not add up",
      ({ tx, id, apples }) =>
        Effect.gen(function* categorizeWhileUnbalanced() {
          yield* changeLine(id, apples, { lineTotal: 600 });
          yield* call("update_transaction", {
            id: tx.id,
            account: checking,
            category: bills,
          });
          return tx.id;
        }),
    ],
    [
      "given a note on one part by hand while the receipt does not add up",
      ({ tx, id, apples }) =>
        Effect.gen(function* noteAPartWhileUnbalanced() {
          yield* changeLine(id, apples, { lineTotal: 600 });
          yield* call("update_transaction", {
            id: tx.id,
            account: checking,
            splits: [
              { category: food, amount: -700, memo: "for a friend" },
              { category: bills, amount: -300 },
            ],
          });
          yield* changeLine(id, apples, { budgetCategoryId: bills });
          return tx.id;
        }),
    ],
  ];

  it.effect.each(byHand)("stays as it was %s, when the receipt adds up again", ([_, change]) =>
    Effect.gen(function* staysAsItWasWhenTheReceipt() {
      const split = yield* splitByReceipt();
      const changed = yield* change(split);
      const before = yield* call("get_transaction", { id: changed });
      const again = yield* changeLine(split.id, split.apples, { lineTotal: 700 });
      expect(again.status).toMatchObject({ balanced: true, matched: true });
      expect(yield* call("get_transaction", { id: changed })).toEqual(before);
      expect(again.autoApplied).toBe(false);
    }),
  );

  it.effect("follows the receipt again after an automatic change of it is undone", () =>
    Effect.gen(function* followsTheReceiptAgainAfterAn() {
      const { tx, id, apples, lamp } = yield* splitByReceipt();
      yield* changeLine(id, lamp, { budgetCategoryId: food });
      expect(yield* amountsOf(tx.id)).toEqual([
        [checking, -1000],
        [food, 1000],
      ]);
      yield* call("undo");
      expect(yield* amountsOf(tx.id)).toEqual([
        [checking, -1000],
        [food, 700],
        [bills, 300],
      ]);
      yield* changeLine(id, apples, { budgetCategoryId: bills });
      expect(yield* amountsOf(tx.id)).toEqual([
        [checking, -1000],
        [bills, 1000],
      ]);
      yield* call("undo");
      yield* call("redo");
      const followed = yield* changeLine(id, lamp, { budgetCategoryId: food });
      expect(followed.autoApplied).toBe(true);
      expect(yield* amountsOf(tx.id)).toEqual([
        [checking, -1000],
        [bills, 700],
        [food, 300],
      ]);
    }),
  );

  it.effect("leaves the receipt to split its next transaction once it is unlinked", () =>
    Effect.gen(function* leavesTheReceiptToSplitIts() {
      const { tx, id } = yield* splitByReceipt();
      yield* unlink(id, tx.id);
      const next = yield* spend();
      expect((yield* get(id)).autoApplied).toBe(true);
      expect(yield* amountsOf(next.id)).toEqual([
        [checking, -1000],
        [food, 700],
        [bills, 300],
      ]);
    }),
  );

  it.effect("follows the receipt after it is merged into the bank's copy", () =>
    Effect.gen(function* followsTheReceiptAfterItIs() {
      const { tx, id, lamp } = yield* splitByReceipt();
      const copy = yield* spend();
      yield* call("merge_transactions", { keep: copy.id, drop: tx.id });
      yield* changeLine(id, lamp, { budgetCategoryId: food });
      expect(yield* amountsOf(copy.id)).toEqual([
        [checking, -1000],
        [food, 1000],
      ]);
    }),
  );

  it.effect("follows the receipt after one of its categories is deleted into another", () =>
    Effect.gen(function* followsTheReceiptAfterOneOf() {
      const { tx, id, lamp } = yield* splitByReceipt();
      const { id: fun } = yield* call("create_category", {
        name: "Fun",
        groupId: present((yield* call("list_categories"))[0]).id,
      });
      yield* call("delete_category", { id: bills, transferCategory: fun });
      yield* changeLine(id, lamp, { budgetCategoryId: food });
      expect(yield* amountsOf(tx.id)).toEqual([
        [checking, -1000],
        [food, 1000],
      ]);
    }),
  );

  it.effect("stays when nothing says what the receipt wrote, as in an older book", () =>
    Effect.gen(function* staysWhenNothingSaysWhatThe() {
      const { tx, id, apples, lamp } = yield* splitByReceipt();
      const client = new DatabaseSync(file);
      client.exec("UPDATE receipts SET auto_applied = 1, auto_applied_split = NULL");
      client.close();
      const before = yield* call("get_transaction", { id: tx.id });
      expect((yield* get(id)).autoApplied).toBe(false);
      yield* changeLine(id, apples, { lineTotal: 600 });
      yield* changeLine(id, apples, { lineTotal: 700 });
      yield* changeLine(id, lamp, { budgetCategoryId: food });
      expect(yield* call("get_transaction", { id: tx.id })).toEqual(before);
    }),
  );
});

describe("a receipt linked while autoApplyReceipts was off", () => {
  it.effect.each(["as the receipt says", "applied by hand"] as const)(
    "keeps its transaction, %s, when an item category changes after it is turned on",
    (how) =>
      Effect.gen(function* keepsItsTransactionWhenAnItem() {
        const fruit = yield* call("create_item_category", {
          name: "Fruit",
          budgetCategoryId: food,
        });
        const tx = yield* spend(1000, { category: food });
        const { id, lines } = yield* add(1000, {
          lines: [{ text: "Apples", lineTotal: 1000, itemCategoryId: fruit.id }],
        });
        expect((yield* get(id)).status.applied).toBe(true);
        if (how === "applied by hand") {
          yield* call("apply_receipt_to_transaction", { id });
        }
        const before = yield* call("get_transaction", { id: tx.id });
        yield* applyByItself();
        yield* call("update_item_category", { id: fruit.id, budgetCategoryId: bills });
        yield* changeLine(id, present(lines[0]).id, { budgetCategoryId: bills });
        expect(yield* call("get_transaction", { id: tx.id })).toEqual(before);
      }),
  );
});

describe("a write whose receipt cannot be settled", () => {
  it.effect("still lands when linking fails", () =>
    Effect.gen(function* stillLandsWhenLinkingFails() {
      const { id } = yield* add();
      failOn("INSERT ON receipt_payments");
      expect((yield* importRow({})).added).toHaveLength(1);
      expect(yield* register()).toHaveLength(1);
      expect(yield* paidBy(id)).toEqual([]);
      expect(reported).toMatchObject([expect.stringContaining(`could not link the receipt ${id}`)]);
      expect(reported[0], "with its cause").toContain("broken on purpose");
    }),
  );

  it.effect("keeps the link, and the transaction whole, when applying fails", () =>
    Effect.gen(function* keepsTheLinkAndTheTransaction() {
      yield* applyByItself();
      const { id } = yield* add();
      failOn("UPDATE OF auto_applied_split ON receipts");
      const tx = yield* spend();
      expect(tx.postings.map(({ amount }) => amount)).toEqual([-1000, 1000]);
      expect((yield* get(id)).status).toMatchObject({ matched: true, applied: false });
    }),
  );

  it.effect("still lands when the receipts cannot even be read, and says so", () =>
    Effect.gen(function* stillLandsWhenTheReceiptsCannot() {
      const tx = yield* spend();
      const client = new DatabaseSync(file);
      client.exec("DROP TABLE receipt_payments");
      client.close();
      const edited = yield* call("update_transaction", { id: tx.id, notes: "weekly shop" });
      expect(edited.notes).toBe("weekly shop");
      expect(reported).toMatchObject([expect.stringContaining("could not settle its receipts")]);
    }),
  );

  it.effect("reports nothing when a receipt only does not fit", () =>
    Effect.gen(function* reportsNothingWhenAReceiptOnly() {
      yield* applyByItself();
      const tx = yield* spend(1000);
      const { id, lines } = yield* add(1000);
      yield* call("update_transaction", {
        id: tx.id,
        account: checking,
        amount: -500,
        splits: [{ category: food, amount: -500 }],
      });
      yield* changeLine(id, present(lines[0]).id, { lineTotal: 600 });
      yield* changeLine(id, present(lines[0]).id, { lineTotal: 700 });
      expect((yield* get(id)).status.applied).toBe(false);
      expect(reported).toEqual([]);
    }),
  );
});
