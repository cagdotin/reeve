import { NodeServices } from "@effect/platform-node";
import { beforeEach, describe, expect, it } from "@effect/vitest";
import { addDays, today } from "@reeve/contract/rules";
import { Effect, Fiber, Path, Stream } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";
import { Caller } from "../src/step-authors.ts";
import { line, startFakeBank, TEST_APP, TEST_KEY } from "./fake-enable-banking.ts";
import type { FakeBank } from "./fake-enable-banking.ts";
import { inBook, reopen, scratch } from "./helpers.ts";
import type { OperationFailure, Scratch } from "./helpers.ts";

const AGENT = "session-1";

const OTHER = "session-2";

const REFUSED =
  "InvalidRequest: The latest change is someone else's, or reeve no longer knows whose it is. Nothing was undone";

const ROWS = 400;

// oxlint-disable-next-line landmines/no-flake-masking-timeout -- This test starts a real process that writes to the book, which outlasts the 5 s default on a loaded machine.
const PROCESS = { timeout: 30_000 };

let s: Scratch;

let book: string;

const call = inBook(
  () => s,
  () => book,
);

const as =
  (caller: string) =>
  <A, E, R>(write: Effect.Effect<A, E, R>) =>
    write.pipe(Effect.provideService(Caller, caller));

const addPayee = (name: string) => call("create_payee", { name });

const undoBy = (by: string) => Effect.suspend(() => call("undo", { by }));

const refusal = ({ _tag, message }: OperationFailure) => `${_tag}: ${message}`;

const refusedFor = (by: string) =>
  Effect.suspend(() => s.fails("undo", { book, by })).pipe(Effect.map(refusal));

const payees = Effect.suspend(() =>
  call("list_payees").pipe(Effect.map((rows) => rows.map(({ name }) => name).toSorted())),
);

beforeEach(() =>
  Effect.gen(function* setUp() {
    s = yield* scratch;
    book = (yield* s.call("create_book", { name: "Test" })).id;
  }),
);

describe("undo by a caller", () => {
  it.effect("reverses that caller's own latest changes, one by one", () =>
    Effect.gen(function* reversesItsOwn() {
      yield* as(AGENT)(addPayee("First"));
      yield* as(AGENT)(addPayee("Second"));
      expect(yield* undoBy(AGENT)).toEqual({ done: true });
      expect(yield* payees).toEqual(["First"]);
      expect(yield* undoBy(AGENT)).toEqual({ done: true });
      expect(yield* payees).toEqual([]);
      expect(yield* undoBy(AGENT)).toEqual({ done: false });
    }),
  );

  it.effect("refuses and changes nothing when a person or another caller came after", () =>
    Effect.gen(function* refusesAnothers() {
      yield* as(AGENT)(addPayee("Agent"));
      yield* addPayee("Person");
      expect(yield* refusedFor(AGENT)).toBe(REFUSED);
      expect(yield* payees).toEqual(["Agent", "Person"]);
      yield* call("undo");
      yield* as(OTHER)(addPayee("Other"));
      expect(yield* refusedFor(AGENT)).toBe(REFUSED);
      expect(yield* payees).toEqual(["Agent", "Other"]);
      expect(yield* undoBy(OTHER)).toEqual({ done: true });
      expect(yield* undoBy(AGENT)).toEqual({ done: true });
    }),
  );

  it.effect("leaves what was undone ready to redo after it refused", () =>
    Effect.gen(function* keepsRedo() {
      yield* addPayee("Kept");
      yield* addPayee("Undone");
      yield* call("undo");
      expect(yield* refusedFor(AGENT)).toBe(REFUSED);
      expect(yield* call("redo")).toEqual({ done: true });
      expect(yield* payees).toEqual(["Kept", "Undone"]);
    }),
  );

  it.effect("without a name still undoes whoever made the change", () =>
    Effect.gen(function* undoesAnyones() {
      yield* as(AGENT)(addPayee("Agent"));
      expect(yield* call("undo")).toEqual({ done: true });
      expect(yield* payees).toEqual([]);
    }),
  );

  it.effect("keeps books apart", () =>
    Effect.gen(function* keepsBooksApart() {
      const other = (yield* s.call("create_book", { name: "Other" })).id;
      yield* as(AGENT)(addPayee("Here"));
      yield* s.call("create_payee", { book: other, name: "There" });
      expect(refusal(yield* s.fails("undo", { book: other, by: AGENT }))).toBe(REFUSED);
      expect(yield* undoBy(AGENT)).toEqual({ done: true });
    }),
  );

  it.effect("refuses after a restart, when nothing is known", () =>
    Effect.gen(function* refusesAfterRestart() {
      yield* as(AGENT)(addPayee("Before"));
      const later = yield* reopen(s.home);
      expect(refusal(yield* later.fails("undo", { book, by: AGENT }))).toBe(REFUSED);
      expect(yield* later.call("list_payees", { book })).toHaveLength(1);
    }),
  );

  it.effect("refuses in a book of the same name that took the place of the old one", () =>
    Effect.gen(function* refusesInANewBook() {
      yield* as(AGENT)(addPayee("Old"));
      yield* s.call("delete_book", { id: book });
      book = (yield* s.call("create_book", { name: "Test" })).id;
      yield* addPayee("New");
      expect(yield* refusedFor(AGENT)).toBe(REFUSED);
    }),
  );

  it.effect("does not take a redone change for the caller's, unless the caller redid it", () =>
    Effect.gen(function* knowsWhoRedid() {
      yield* as(AGENT)(addPayee("Agent"));
      yield* call("undo");
      yield* call("redo");
      expect(yield* refusedFor(AGENT)).toBe(REFUSED);
      yield* call("undo");
      yield* as(AGENT)(call("redo"));
      expect(yield* refusedFor(OTHER)).toBe(REFUSED);
      expect(yield* undoBy(AGENT)).toEqual({ done: true });
      expect(yield* payees).toEqual([]);
    }),
  );

  it.effect("does not take a person's change for the caller's after a write without effect", () =>
    Effect.gen(function* takesNoStep() {
      const account = (yield* call("create_account", { name: "Cash" })).id;
      const row = { date: "2024-01-01", amount: -500, cleared: true };
      const { id } = yield* call("create_transaction", { account, ...row });
      yield* as(AGENT)(call("update_transaction", { id, account, amount: -500 }));
      yield* as(AGENT)(call("import_transactions", { account, rows: [row] }));
      yield* Effect.flip(
        as(AGENT)(call("update_transaction", { id, account, category: "missing" })),
      );
      expect(yield* refusedFor(AGENT)).toBe(REFUSED);
      expect((yield* call("list_transactions")).rows).toHaveLength(1);
    }),
  );

  it.effect("covers the 100 steps undo keeps and no more", () =>
    Effect.gen(function* coversTheKeptSteps() {
      const kept = 100;
      for (let n = 0; n <= kept; n += 1) {
        yield* as(AGENT)(addPayee(`Payee ${n}`));
      }
      for (let n = 0; n < kept; n += 1) {
        expect(yield* undoBy(AGENT)).toEqual({ done: true });
      }
      expect(yield* undoBy(AGENT)).toEqual({ done: false });
      expect(yield* payees).toEqual(["Payee 0"]);
    }),
  );

  it.effect("knows who asked for a write in slices", () =>
    Effect.gen(function* knowsSlices() {
      const account = (yield* call("create_account", { name: "Cash" })).id;
      const rows = Array.from({ length: ROWS }, (_, index) => ({
        date: "2024-01-01",
        amount: -100 - index,
      }));
      yield* as(AGENT)(call("import_transactions", { account, rows }));
      expect(yield* refusedFor(OTHER)).toBe(REFUSED);
      expect(yield* undoBy(AGENT)).toEqual({ done: true });
      expect((yield* call("list_transactions")).rows).toEqual([]);
    }),
  );

  it.effect("judges the latest change when its turn comes, not when it was asked for", () =>
    Effect.gen(function* judgesInTurn() {
      const account = (yield* call("create_account", { name: "Cash" })).id;
      const rows = Array.from({ length: ROWS }, (_, index) => ({
        date: "2024-01-01",
        amount: -100 - index,
      }));
      const importing = yield* Effect.forkChild(
        as(AGENT)(call("import_transactions", { account, rows })),
      );
      yield* Effect.yieldNow;
      expect(importing.pollUnsafe()).toBeUndefined();
      const waiting = [
        yield* Effect.forkChild(as(OTHER)(addPayee("Other"))),
        yield* Effect.forkChild(addPayee("Person")),
      ];
      yield* Effect.yieldNow;
      const undoing = yield* Effect.forkChild(refusedFor(AGENT));
      yield* Fiber.join(importing);
      yield* Fiber.joinAll(waiting);
      expect(yield* Fiber.join(undoing)).toBe(REFUSED);
      expect((yield* call("list_transactions", { limit: ROWS + 1 })).rows).toHaveLength(ROWS);
      yield* call("undo");
      expect(yield* refusedFor(AGENT)).toBe(REFUSED);
      expect(yield* undoBy(OTHER)).toEqual({ done: true });
      expect(yield* undoBy(AGENT)).toEqual({ done: true });
    }),
  );
});

it.effect(
  "undo by a caller refuses what another process wrote, without a server between them",
  () =>
    Effect.gen(function* refusesAnotherProcess() {
      const path = yield* Path.Path;
      const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
      const elsewhere = Effect.fnUntraced(function* elsewhere(role: string) {
        const handle = yield* spawner.spawn(
          ChildProcess.make(process.execPath, [
            path.join(import.meta.dirname, "other-process.ts"),
            role,
            s.home,
          ]),
        );
        expect(yield* Stream.mkString(Stream.decodeText(handle.stderr))).toBe("");
        expect(yield* handle.exitCode).toBe(0);
      }, Effect.scoped);
      yield* as(AGENT)(addPayee("Agent"));
      yield* elsewhere("add-payee");
      expect(yield* refusedFor(AGENT)).toBe(REFUSED);
      expect(yield* payees).toEqual(["Agent", "Elsewhere"]);
      yield* elsewhere("undo-and-add-payee");
      expect(yield* refusedFor(AGENT), "the same place in the history").toBe(REFUSED);
      yield* elsewhere("undo-and-redo");
      expect(yield* refusedFor(AGENT)).toBe(REFUSED);
      yield* call("undo");
      expect(yield* undoBy(AGENT), "the agent's own change is the latest again").toEqual({
        done: true,
      });
      expect(yield* payees).toEqual([]);
    }).pipe(Effect.provide(NodeServices.layer)),
  PROCESS,
);

describe("undo by a caller of a bank fetch", () => {
  let fake: FakeBank;

  beforeEach(() =>
    Effect.gen(function* startBank() {
      fake = yield* startFakeBank;
    }),
  );

  const linkAccounts = Effect.fnUntraced(function* linkAccounts() {
    const redirectUrl = "https://localhost/reeve";
    yield* s.call("set_bank_credentials", { applicationId: TEST_APP, key: TEST_KEY, redirectUrl });
    const accounts = ["a", "b"].map((uid) => ({
      uid,
      name: uid,
      identification_hash: uid,
      lines: [line(`${uid}1`, addDays(today(), -3), -500, "Shop")],
    }));
    fake.sessionAccounts = accounts;
    const begun = yield* call("begin_bank_link", { bank: "Erste Bank", country: "AT" });
    const state = new URL(begun.url).searchParams.get("state");
    const connection = yield* call("complete_bank_link", {
      redirectUrl: `${redirectUrl}?code=good-code&state=${state}`,
    });
    for (const { uid } of accounts) {
      yield* call("link_bank_account", {
        connection: connection.id,
        providerAccount: uid,
        name: uid,
        historyStart: addDays(today(), -60),
      });
    }
  });

  const count = Effect.suspend(() =>
    call("list_transactions").pipe(Effect.map(({ rows }) => rows.length)),
  );

  it.effect("takes a step for each account, each the caller's, and never one beyond", () =>
    Effect.gen(function* takesAStepEach() {
      yield* linkAccounts();
      const before = yield* count;
      const results = yield* as(AGENT)(call("sync_bank_accounts", { force: true }));
      expect(results.map(({ added }) => added)).toEqual([1, 1]);
      const fetched = yield* count;
      expect(yield* undoBy(AGENT)).toEqual({ done: true });
      expect(yield* undoBy(AGENT)).toEqual({ done: true });
      expect(fetched).toBeGreaterThan(before);
      expect(yield* count).toBe(before);
      expect(yield* refusedFor(AGENT), "the link before it was a person's").toBe(REFUSED);
    }),
  );

  it.effect("refuses when a person wrote after the fetch, and a fetch nobody asked for", () =>
    Effect.gen(function* refusesAfterAPerson() {
      yield* linkAccounts();
      yield* as(AGENT)(call("sync_bank_accounts", { force: true }));
      yield* addPayee("Person");
      expect(yield* refusedFor(AGENT)).toBe(REFUSED);
      yield* call("undo");
      yield* call("undo");
      for (const { lines, uid } of fake.sessionAccounts) {
        lines.push(line(`${uid}2`, addDays(today(), -2), -700, "Later"));
      }
      const again = yield* call("sync_bank_accounts", { force: true });
      expect(again.map(({ added }) => added)).toEqual([1, 1]);
      const fetched = yield* count;
      expect(yield* refusedFor(AGENT)).toBe(REFUSED);
      expect(yield* count).toBe(fetched);
    }),
  );
});
