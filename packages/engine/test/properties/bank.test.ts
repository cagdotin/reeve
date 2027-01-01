import { Effect } from "effect";
import * as fc from "fast-check";
import { afterAll, beforeAll, describe, expect, it } from "@effect/vitest";
import { line, startFakeBank, TEST_APP, TEST_KEY } from "../fake-enable-banking.ts";
import type { FakeAccount } from "../fake-enable-banking.ts";
import { checkProperty, present } from "../helpers.ts";
import { runsOr, SEED } from "./budget.ts";
import { deletedLinesStayOut, heldLines, secondFetchChangedNothing } from "./rules.ts";
import { runSequence } from "./run.ts";
import { STEP_KINDS, stepArbitrary } from "./steps.ts";
import type { Context, Step } from "./steps.ts";
import { freezeOnlyDate, thawClock } from "./world.ts";
import type { World } from "./world.ts";

const NEVER = 3_600_000;

const DEFAULT_RUNS = 25;

const MAX_STEPS = 16;

const REDIRECT = "https://localhost/reeve";

const CHECKING_WITH_ENTRIES_AND_AN_EMPTY_ACCOUNT = [0, 3];

const runs = runsOr(DEFAULT_RUNS);

const sentLine = fc.record({
  day: fc.integer({ min: 1, max: 15 }),
  amount: fc.oneof(
    fc.constantFrom(-1000, -700, -500, 500, 1000),
    fc.integer({ min: -5000, max: 5000 }).filter((each) => each !== 0),
  ),
  party: fc.constantFrom("Rewe", "Aldi", "Shell", "Rent"),
});

const fetch = fc.record({
  bank: fc.constant("sends and is fetched" as const),
  account: fc.nat({ max: CHECKING_WITH_ENTRIES_AND_AN_EMPTY_ACCOUNT.length - 1 }),
  lines: fc.array(sentLine, { maxLength: 2 }),
});

const deletion = fc.record({
  bank: fc.constant("line is deleted" as const),
  at: fc.nat({ max: 63 }),
});

type BankStep =
  | (typeof fetch extends fc.Arbitrary<infer A> ? A : never)
  | (typeof deletion extends fc.Arbitrary<infer A> ? A : never);

const sequence = fc.array(
  fc.oneof(
    { weight: 8, arbitrary: fetch },
    { weight: 6, arbitrary: deletion },
    { weight: 2, arbitrary: fc.constant(STEP_KINDS.undo.of({})) },
    { weight: 1, arbitrary: fc.constant(STEP_KINDS.redo.of({})) },
    { weight: 4, arbitrary: stepArbitrary },
  ),
  { maxLength: MAX_STEPS, size: "max" },
);

const withImportedLine = (world: World) =>
  world.db
    .all<{ id: string }>(
      "SELECT DISTINCT transaction_id AS id FROM postings WHERE imported_id IS NOT NULL ORDER BY id",
    )
    .map(({ id }) => id);

const openBank = Effect.gen(function* openBank() {
  const fake = yield* startFakeBank;
  const accounts = CHECKING_WITH_ENTRIES_AND_AN_EMPTY_ACCOUNT.map((at): FakeAccount => ({
    uid: `uid-${at}`,
    name: `Bank ${at}`,
    identification_hash: `hash-${at}`,
    lines: [],
  }));
  fake.sessionAccounts = accounts;
  fake.validUntil = "2026-12-01T00:00:00Z";
  const linked: string[] = [];
  const taken = new Set<string>();
  let sent = 0;
  let fetched = "";
  let gone: ReadonlySet<string> = new Set();

  const link = Effect.fnUntraced(function* link({ world, pools }: Context) {
    yield* world.call("set_bank_credentials", {
      applicationId: TEST_APP,
      key: TEST_KEY,
      redirectUrl: REDIRECT,
    });
    const begun = yield* world.call("begin_bank_link", { bank: "Erste Bank", country: "AT" });
    const state = new URL(begun.url).searchParams.get("state");
    const connection = yield* world.call("complete_bank_link", {
      redirectUrl: `${REDIRECT}?code=good-code&state=${state}`,
    });
    for (const [index, at] of CHECKING_WITH_ENTRIES_AND_AN_EMPTY_ACCOUNT.entries()) {
      const account = present(pools.accounts[at]);
      linked.push(account);
      yield* world.call("link_bank_account", {
        connection: connection.id,
        providerAccount: present(accounts[index]).uid,
        account,
        historyStart: "2026-05-01",
      });
    }
  });

  const stepOf = (drawn: BankStep): Step => {
    const shown = { made: undefined, [fc.toStringMethod]: () => fc.stringify(drawn) };
    if (drawn.bank === "line is deleted") {
      return {
        ...shown,
        op: "delete_transactions",
        input: ({ world }) => {
          const held = withImportedLine(world);
          const id = held[drawn.at % Math.max(1, held.length)] ?? "nothing-here";
          return { ids: [id], confirmReconciled: true };
        },
      };
    }
    return {
      ...shown,
      op: "sync_bank_accounts",
      input: ({ world }) => {
        for (const { day, amount, party } of drawn.lines) {
          sent += 1;
          present(accounts[drawn.account]).lines.push(
            line(`line-${sent}`, `2026-06-${String(day).padStart(2, "0")}`, amount, party),
          );
        }
        const held = heldLines(world);
        gone = new Set([...taken].filter((id) => !held.has(id)));
        fetched = present(linked[drawn.account]);
        return { account: fetched, force: true };
      },
    };
  };

  const checkFetch = Effect.fnUntraced(function* checkFetch(world: World) {
    const held = heldLines(world);
    deletedLinesStayOut(gone, held);
    for (const id of held) {
      taken.add(id);
    }
    const before = world.dump();
    const again = yield* world.call("sync_bank_accounts", { account: fetched, force: true });
    const result = present(again[0]);
    expect(["ok", "attention"], "the bank answered").toContain(result.status);
    secondFetchChangedNothing(before, world.dump(), result);
    return gone.size;
  });

  const balancesAreTheirLines = Effect.fnUntraced(function* balancesAreTheirLines(world: World) {
    for (const { id, balance } of yield* world.call("list_accounts")) {
      const { rows } = yield* world.call("list_transactions", { account: id, limit: 100_000 });
      expect(
        rows.reduce((total, row) => total + row.amount, 0),
        "an account's balance is its lines",
      ).toBe(balance);
    }
  });

  return { link, stepOf, checkFetch, balancesAreTheirLines };
});

beforeAll(freezeOnlyDate);

afterAll(thawClock);

describe("bank fetches among random operations", () => {
  it.effect(
    "keep the ledger's rules, leave deleted lines out and find nothing the second time",
    () =>
      Effect.gen(function* fetchesAmongRandomOperations() {
        let leftOut = 0;
        yield* checkProperty(
          [sequence],
          (drawn) =>
            Effect.gen(function* fetchesBetweenSteps() {
              const bank = yield* openBank;
              const steps = drawn.map((each) => ("bank" in each ? bank.stepOf(each) : each));
              yield* runSequence(steps, new Map(), {
                begin: bank.link,
                afterWrite: Effect.fnUntraced(function* afterWrite({ op }, { world }) {
                  if (op === "sync_bank_accounts") {
                    leftOut += yield* bank.checkFetch(world);
                  }
                }),
                finish: bank.balancesAreTheirLines,
              });
            }),
          { numRuns: runs, seed: SEED, includeErrorInReport: true },
        );
        if (runs >= DEFAULT_RUNS) {
          expect(leftOut, "some fetch had a deleted line to leave out").toBeGreaterThan(0);
        }
      }),
    {
      // oxlint-disable-next-line landmines/no-flake-masking-timeout -- REEVE_PROPERTY_RUNS scales this property far past the default budget (pnpm test:properties, the benchmark)
      timeout: NEVER,
    },
  );
});
