import { Effect, Random } from "effect";
import { addDays, today } from "@reeve/contract/rules";
import { beforeEach, describe, expect, it } from "@effect/vitest";
import { line, startFakeBank, TEST_APP, TEST_KEY } from "./fake-enable-banking.ts";
import type { FakeAccount, FakeBank } from "./fake-enable-banking.ts";
import { scratch, inBook, present } from "./helpers.ts";
import type { Scratch } from "./helpers.ts";

describe("The promise of a fetch: whatever a person does between fetches, fetching again adds nothing and each account's cleared balance stays what the book's own postings say.", () => {
  let s: Scratch;

  let fake: FakeBank;

  let book: string;

  const call = inBook(
    () => s,
    () => book,
  );

  const REDIRECT = "https://localhost/reeve";

  beforeEach(() =>
    Effect.gen(function* setUp() {
      s = yield* scratch;
      fake = yield* startFakeBank;
      book = (yield* s.call("create_book", { name: "Probe" })).id;
      yield* s.call("set_bank_credentials", {
        applicationId: TEST_APP,
        key: TEST_KEY,
        redirectUrl: REDIRECT,
      });
    }),
  );

  const linkTwoAccounts = Effect.fnUntraced(function* linkTwoAccounts() {
    const accounts: FakeAccount[] = [
      { uid: "a", name: "A", identification_hash: "a", lines: [] },
      { uid: "b", name: "B", identification_hash: "b", lines: [] },
    ];

    fake.sessionAccounts = accounts;
    const begun = yield* call("begin_bank_link", { bank: "Erste Bank", country: "AT" });
    const state = new URL(begun.url).searchParams.get("state");

    const connection = yield* call("complete_bank_link", {
      redirectUrl: `${REDIRECT}?code=good-code&state=${state}`,
    });

    const ids: string[] = [];

    for (const account of accounts) {
      const link = yield* call("link_bank_account", {
        connection: connection.id,
        providerAccount: account.uid,
        name: present(account.name),
        historyStart: addDays(today(), -60),
      });

      ids.push(link.account);
    }

    return { accounts, ids };
  });

  const registerOf = Effect.fnUntraced(function* registerOf(account: string) {
    const { rows } = yield* call("list_transactions", { account });

    return rows
      .map((row) => `${row.date} ${row.amount} ${row.cleared}`)
      .sort()
      .join("|");
  });

  describe("fetching converges", () => {
    it.effect.each([1, 2, 3, 4, 5, 6, 7, 8])("under random activity, seed %i", (seed) =>
      Effect.gen(function* underRandomActivitySeed() {
        const pick = (below: number) => Random.nextIntBetween(0, below, { halfOpen: true });
        const { accounts, ids } = yield* linkTwoAccounts();
        let serial = 0;
        let undoableFetchesNotTheAccountsBeneath = 0;

        for (let round = 0; round < 12; round += 1) {
          const move = yield* pick(5);
          const index = yield* pick(accounts.length);
          const account = present(ids[index]);

          if (move <= 1) {
            serial += 1;
            present(accounts[index]).lines.push(
              line(
                `L${serial}`,
                addDays(today(), -1 - (yield* pick(40))),
                ((yield* pick(2)) === 0 ? -1 : 1) * (100 + (yield* pick(5000))),
                `Party ${yield* pick(4)}`,
              ),
            );
          } else if (move === 2) {
            const { rows } = yield* call("list_transactions", { account });
            const row = rows[yield* pick(rows.length)];

            if (row !== undefined) {
              yield* call("delete_transactions", { ids: [row.transactionId] });
              undoableFetchesNotTheAccountsBeneath += 1;
            }
          } else if (move === 3 && undoableFetchesNotTheAccountsBeneath > 0) {
            yield* call("undo");
            undoableFetchesNotTheAccountsBeneath -= 1;
          }

          const [fetched] = yield* call("sync_bank_accounts", { account, force: true });

          if (present(fetched).added + present(fetched).updated > 0) {
            undoableFetchesNotTheAccountsBeneath += 1;
          }

          const before = yield* Effect.forEach(ids, registerOf, { concurrency: "unbounded" });
          const again = yield* call("sync_bank_accounts", { force: true });
          expect(
            again.map((result) => result.added + result.updated),
            `round ${round}: a second fetch finds nothing to do`,
          ).toEqual([0, 0]);
          expect(
            yield* Effect.forEach(ids, registerOf, { concurrency: "unbounded" }),
            `round ${round}: nor changes a line`,
          ).toEqual(before);
        }

        const listed = yield* call("list_accounts");

        for (const id of ids) {
          const { rows } = yield* call("list_transactions", { account: id });
          const sum = rows.reduce((total: number, row: any) => total + row.amount, 0);
          expect(
            present(listed.find((each) => each.id === id)).balance,
            "balance is its lines",
          ).toBe(sum);
        }
      }).pipe(Random.withSeed(seed)),
    );
  });
});
