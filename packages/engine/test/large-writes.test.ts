import { expect, it } from "@effect/vitest";
import { Effect, Fiber } from "effect";
import { DatabaseSync } from "node:sqlite";
import { afterEach, vi } from "vitest";
import { addDays, today } from "@reeve/contract/rules";
import { SliceMillis } from "../src/run-in-book.ts";
import { line, startFakeBank, TEST_APP, TEST_KEY } from "./fake-enable-banking.ts";
import { present, scratch } from "./helpers.ts";

const ROWS = 400;

const world = Effect.gen(function* world() {
  const s = yield* scratch;
  const account = (yield* s.call("create_account", { name: "Cash", type: "asset" })).id;
  const [group] = yield* s.call("list_categories");
  const [food] = present(group).categories.map(({ id }) => id);
  return { s, account, food: present(food) };
});

const lines = (count: number) =>
  Array.from({ length: count }, (_, index) => ({
    date: "2024-01-01",
    amount: -100 - index,
    payee: `Payee ${index % 7}`,
  }));

const largeApply = Effect.gen(function* largeApply() {
  const made = yield* world;
  const { s, account } = made;
  yield* s.call("import_transactions", { account, rows: lines(ROWS) });
  yield* s.call("create_rule", {
    conditions: [{ op: "lt", field: "amount", value: 0 }],
    actions: [{ op: "set", field: "notes", value: "seen" }],
  });
  const seen = Effect.map(
    s.call("list_transactions", { limit: ROWS + 1 }),
    ({ rows }) => rows.filter(({ notes }) => notes === "seen").length,
  );
  const applying = yield* Effect.forkChild(
    s.call("apply_rules", { conditions: [{ op: "lt", field: "amount", value: 0 }] }),
  );
  yield* Effect.yieldNow;
  return { ...made, seen, applying };
});

it.effect("a large apply lets others read, and their writes wait for it", () =>
  Effect.gen(function* letsOthersRead() {
    const { s, seen, applying } = yield* largeApply;
    expect(yield* seen).toBe(0);
    expect(applying.pollUnsafe()).toBeUndefined();
    yield* s.call("create_payee", { name: "Meanwhile" });
    expect(yield* seen).toBe(ROWS);
    expect((yield* Fiber.join(applying)).updated).toHaveLength(ROWS);
    yield* s.call("undo");
    expect(yield* seen).toBe(ROWS);
    yield* s.call("undo");
    expect(yield* seen).toBe(0);
  }),
);

it.effect("a large apply finishes when the one who asked is gone", () =>
  Effect.gen(function* finishes() {
    const { seen, applying } = yield* largeApply;
    yield* Fiber.interrupt(applying);
    expect(yield* seen).toBe(ROWS);
  }),
);

it.effect("a refused import leaves nothing behind and the book open for writing", () =>
  Effect.gen(function* leavesNothing() {
    const { s } = yield* world;
    const rows = lines(2);
    const refused = yield* s.fails("import_transactions", { account: "gone", rows });
    expect(refused._tag).toBe("NotFound");
    yield* s.call("create_payee", { name: "After" });
    expect((yield* s.call("list_transactions")).rows).toEqual([]);
  }),
);

afterEach(() => {
  vi.restoreAllMocks();
});

const ruleReads = Effect.fnUntraced(function* ruleReads(
  { s, account }: Effect.Success<typeof world>,
  count: number,
) {
  const prepare = vi.spyOn(DatabaseSync.prototype, "prepare");
  yield* s.call("import_transactions", { account, rows: lines(count) });
  yield* s.call("apply_rules", { conditions: [{ op: "lt", field: "amount", value: 0 }] });
  const reads = prepare.mock.calls.filter(([sql]) => /from "(?:rules|schedules)"/u.test(sql));
  prepare.mockRestore();
  return reads.length;
});

it.effect("an import and an apply read the rules once, not once per row", () =>
  Effect.gen(function* readOnce() {
    const made = yield* world;
    const few = yield* ruleReads(made, 2);
    expect(yield* ruleReads(made, 30)).toBe(few);
  }),
);

const at = (day: string) => ({ date: `2024-03-${day}`, payee: "Shop" });

it.effect("a rule learned while importing applies to the lines after it", () =>
  Effect.gen(function* learnsWhileImporting() {
    const { s, account, food } = yield* world;
    const entry = (day: string, amount: number) =>
      s.call("create_transaction", { account, amount, ...at(day) });
    yield* Effect.all([entry("01", -1), entry("02", -2), entry("03", -3)]);
    const { rows } = yield* s.call("import_transactions", {
      account,
      rows: [
        { ...at("01"), amount: -1, category: food },
        { ...at("02"), amount: -2, category: food },
        { ...at("03"), amount: -3, category: food },
        { ...at("20"), amount: -4 },
      ],
    });
    expect(rows.map(({ status }) => status)).toEqual(["update", "update", "update", "new"]);
    const added = yield* s.call("get_transaction", { id: present(rows[3]?.transactionId) });
    expect(added.postings.map(({ accountId }) => accountId)).toContain(food);
  }),
);

const FEW = 5;

const everyStepASlice = Effect.provideService(SliceMillis, 0);

const otherProcess = (file: string) =>
  Effect.acquireRelease(
    Effect.sync(() => new DatabaseSync(file, { timeout: 0 })),
    (client) =>
      Effect.sync(() => {
        client.close();
      }),
  );

const canWrite = (client: DatabaseSync) => {
  try {
    client.exec("BEGIN IMMEDIATE; ROLLBACK");
    return true;
  } catch {
    return false;
  }
};

const failingAtTheThirdLine = (client: DatabaseSync) => {
  client.exec(
    "CREATE TRIGGER boom BEFORE INSERT ON postings WHEN abs(new.amount) = 102 BEGIN SELECT RAISE(ABORT, 'boom'); END",
  );
};

const uncategorized = Effect.gen(function* uncategorizedLines() {
  const made = yield* world;
  const { s, account, food } = made;
  yield* s.call("import_transactions", { account, rows: lines(FEW) });
  const inFood = Effect.map(
    s.call("list_transactions"),
    ({ rows }) =>
      rows.filter(
        ({ counterpart }) => counterpart !== null && "id" in counterpart && counterpart.id === food,
      ).length,
  );
  const definition = {
    conditions: [{ op: "lt" as const, field: "amount" as const, value: 0 }],
    actions: [{ op: "set" as const, field: "category" as const, value: food }],
  };
  return { ...made, inFood, definition };
});

it.effect.each(["create_rule", "update_rule"] as const)(
  "%s gives way, shows nothing half done, and is one undo step",
  (operation) =>
    Effect.gen(function* savesInSlices() {
      const { s, inFood, definition } = yield* uncategorized;
      const idle =
        operation === "update_rule"
          ? yield* s.call("create_rule", { ...definition, actions: [] })
          : null;
      const { file } = yield* s.call("get_book");
      const other = yield* otherProcess(file);
      const save =
        idle === null
          ? s.call("create_rule", definition)
          : s.call("update_rule", { id: idle.id, actions: definition.actions });
      const saving = yield* Effect.forkChild(everyStepASlice(save));
      yield* Effect.yieldNow;
      expect(saving.pollUnsafe()).toBeUndefined();
      expect(canWrite(other)).toBe(false);
      expect(yield* inFood).toBe(0);
      const preview = yield* s.call("preview_import", {
        account: present(yield* s.call("list_accounts"))[0]?.id ?? "",
        content: "date,amount\n2024-01-01,-999.00\n",
        fileType: "csv",
      });
      expect(preview.rows).toHaveLength(1);
      yield* s.call("create_payee", { name: "Meanwhile" });
      expect(yield* inFood).toBe(FEW);
      expect((yield* Fiber.join(saving)).recategorized).toHaveLength(FEW);
      yield* s.call("undo");
      yield* s.call("undo");
      expect(yield* inFood).toBe(0);
      expect(yield* s.call("list_rules")).toHaveLength(idle === null ? 0 : 1);
    }),
);

it.effect("a rule save that fails halfway leaves no rule and no category", () =>
  Effect.gen(function* failsWhole() {
    const { s, inFood, definition } = yield* uncategorized;
    const { file } = yield* s.call("get_book");
    const other = yield* otherProcess(file);
    failingAtTheThirdLine(other);
    const failed = yield* everyStepASlice(s.fails("create_rule", definition));
    expect(failed._tag).toBe("StorageError");
    expect(yield* inFood).toBe(0);
    expect(yield* s.call("list_rules")).toEqual([]);
    expect(canWrite(other)).toBe(true);
  }),
);

const linkedBank = Effect.gen(function* linkedBankAccount() {
  const s = yield* scratch;
  const fake = yield* startFakeBank;
  const day = addDays(today(), -1);
  fake.sessionAccounts = [
    {
      uid: "giro",
      name: "Giro",
      lines: Array.from({ length: FEW }, (_, index) =>
        line(`E${index}`, day, -100 - index, "Shop"),
      ),
    },
  ];
  yield* s.call("set_bank_credentials", {
    applicationId: TEST_APP,
    key: TEST_KEY,
    redirectUrl: "https://localhost/reeve",
  });
  yield* s.call("begin_bank_link", { bank: "Erste Bank", country: "AT" });
  const connection = yield* s.call("complete_bank_link", { redirectUrl: "good-code" });
  const { account } = yield* s.call("link_bank_account", {
    connection: connection.id,
    providerAccount: "giro",
    name: "Giro",
    historyStart: addDays(today(), -30),
  });
  const sync = Effect.map(s.call("sync_bank_accounts", { account }), ([result]) => present(result));
  const held = Effect.map(s.call("list_transactions", { account }), ({ rows }) => rows.length);
  const other = yield* otherProcess((yield* s.call("get_book")).file);
  return { s, sync, held, other };
});

it.live("a bank sync gives way while it saves, and is all there or not at all", () =>
  Effect.gen(function* syncsInSlices() {
    const { s, sync, held, other } = yield* linkedBank;
    const syncing = yield* Effect.forkChild(everyStepASlice(sync));
    while (canWrite(other)) {
      expect(syncing.pollUnsafe()).toBeUndefined();
      yield* Effect.yieldNow;
    }
    expect(yield* held).toBe(0);
    yield* s.call("create_payee", { name: "Meanwhile" });
    const saved = yield* held;
    expect(saved).toBeGreaterThanOrEqual(FEW);
    expect(yield* Fiber.join(syncing)).toMatchObject({ status: "ok", added: FEW });
    yield* s.call("undo");
    yield* s.call("undo");
    expect(yield* held).toBe(0);
  }),
);

const linesSeen = (client: DatabaseSync) =>
  client.prepare("SELECT count(*) AS count FROM seen_imports").get()?.count;

it.live("a bank sync holds one write lock from its preview until its lines are in", () =>
  Effect.gen(function* holdsOneLock() {
    const { sync, other } = yield* linkedBank;
    const syncing = yield* Effect.forkChild(everyStepASlice(sync));
    while (canWrite(other)) {
      expect(syncing.pollUnsafe()).toBeUndefined();
      yield* Effect.yieldNow;
    }
    while (!canWrite(other)) {
      yield* Effect.yieldNow;
    }
    expect(linesSeen(other)).toBe(FEW);
    yield* Fiber.join(syncing);
  }),
);

it.live("a bank sync that fails halfway saves no line, and the next one takes them all", () =>
  Effect.gen(function* syncFailsWhole() {
    const { sync, held, other } = yield* linkedBank;
    failingAtTheThirdLine(other);
    expect(yield* everyStepASlice(sync)).toMatchObject({ status: "failed", added: 0 });
    expect(yield* held).toBe(0);
    other.exec("DROP TRIGGER boom");
    expect(yield* sync).toMatchObject({ status: "ok", added: FEW });
  }),
);
