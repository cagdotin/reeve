import { DatabaseSync } from "node:sqlite";
import { addDays, today } from "@reeve/contract/rules";
import { Clock, DateTime, Effect, Fiber, Schema } from "effect";
import { assert, beforeEach, describe, expect, it } from "@effect/vitest";
import { line, startFakeBank, TEST_APP, TEST_KEY } from "./fake-enable-banking.ts";
import type { FakeAccount, FakeBank, FakeLine } from "./fake-enable-banking.ts";
import { syncDueBankAccounts } from "../src/bank/auto-sync.ts";
import { Books } from "../src/books.ts";
import { scratch, inBook, present } from "./helpers.ts";
import type { BookInput, OperationFailure, RuleAction, Scratch } from "./helpers.ts";

let s: Scratch;

let fake: FakeBank;

let book: string;

const call = inBook(
  () => s,
  () => book,
);

const day = (back: number) => addDays(today(), -back);

const REDIRECT = "https://localhost/reeve";

const erste: FakeAccount = {
  uid: "erste-1",
  name: "Giro",
  iban: "AT001",
  identification_hash: "hash-erste",
  lines: [],
};

const revolut: FakeAccount = {
  uid: "revolut-1",
  name: "Main",
  identification_hash: "hash-revolut",
  lines: [],
};

const setUp = () =>
  s.call("set_bank_credentials", { applicationId: TEST_APP, key: TEST_KEY, redirectUrl: REDIRECT });

type OnePerName<Names extends readonly string[]> = readonly string[] & {
  readonly [Index in keyof Names]: string;
};

const isOnePerName = <Names extends readonly string[]>(
  ids: readonly string[],
  names: Names,
): ids is OnePerName<Names> => ids.length === names.length;

const connect: <const Names extends readonly string[]>(
  bank: string,
  accounts: readonly FakeAccount[],
  names: Names,
) => Effect.Effect<OnePerName<Names>, OperationFailure> = Effect.fnUntraced(
  function* connect(bank, accounts, names) {
    fake.sessionAccounts = [...accounts];
    const begun = yield* call("begin_bank_link", { bank, country: "AT" });
    const state = new URL(begun.url).searchParams.get("state");
    const connection = yield* call("complete_bank_link", {
      redirectUrl: `${REDIRECT}?code=good-code&state=${state}`,
    });
    const ids: string[] = [];
    for (const [index, account] of accounts.entries()) {
      const link = yield* call("link_bank_account", {
        connection: connection.id,
        providerAccount: account.uid,
        name: present(names[index]),
        historyStart: day(60),
      });
      ids.push(link.account);
    }
    assert(isOnePerName(ids, names), "one linked account per given name");
    return ids;
  },
);

const sync = Effect.fnUntraced(function* sync(
  account?: string,
  extra: Partial<BookInput<"sync_bank_accounts">> = {},
) {
  const [result] = yield* call(
    "sync_bank_accounts",
    account === undefined ? extra : { account, ...extra },
  );
  return result;
});

const balance = Effect.fnUntraced(function* balance(id: string) {
  return present((yield* call("list_accounts")).find((each) => each.id === id)).balance;
});

const rows = Effect.fnUntraced(function* rows(id: string) {
  return (yield* call("list_transactions", { account: id })).rows;
});

beforeEach(() =>
  Effect.gen(function* freshBank() {
    s = yield* scratch;
    fake = yield* startFakeBank;
    book = (yield* s.call("create_book", { name: "Probe" })).id;
    erste.lines = [];
    revolut.lines = [];
    delete erste.balances;
    delete revolut.balances;
  }),
);

describe("credentials", () => {
  it.effect("keeps the key readable only by this user and never returns it", () =>
    Effect.gen(function* keepsTheKeyReadableOnlyBy() {
      const answer = yield* setUp();
      expect(JSON.stringify(answer)).not.toContain("PRIVATE KEY");
      const status = yield* call("bank_status");
      expect(status).toMatchObject({
        configured: true,
        applicationId: TEST_APP,
        redirectUrl: REDIRECT,
      });
      expect(JSON.stringify(status)).not.toContain("PRIVATE KEY");
      const file = s.path.join(s.home, "bank", "enable-banking.pem");
      expect(yield* Effect.orDie(s.files.readFileString(file))).toBe(TEST_KEY);
      expect((yield* Effect.orDie(s.files.stat(file))).mode % 0o100).toBe(0);
      expect((yield* Effect.orDie(s.files.stat(s.path.join(s.home, "bank")))).mode % 0o100).toBe(0);
    }),
  );

  it.effect("takes the key from a file", () =>
    Effect.gen(function* takesTheKeyFromAFile() {
      const path = s.path.join(s.home, "downloaded.pem");
      yield* Effect.orDie(s.files.writeFileString(path, TEST_KEY));
      yield* s.call("set_bank_credentials", {
        applicationId: TEST_APP,
        keyPath: path,
        redirectUrl: REDIRECT,
      });
      expect((yield* call("bank_status")).configured).toBe(true);
    }),
  );

  it.effect("refuses what is not an RSA key, without repeating it", () =>
    Effect.gen(function* refusesWhatIsNotAnRsa() {
      const error = yield* s.fails("set_bank_credentials", {
        applicationId: TEST_APP,
        key: "my-secret-text",
        redirectUrl: REDIRECT,
      });
      expect(error._tag).toBe("InvalidRequest");
      expect(error.message).not.toContain("my-secret-text");
      expect((yield* call("bank_status")).configured).toBe(false);
    }),
  );

  it.effect("refuses a redirect the provider would refuse", () =>
    Effect.gen(function* refusesARedirectTheProviderWould() {
      const error = yield* s.fails("set_bank_credentials", {
        applicationId: TEST_APP,
        key: TEST_KEY,
        redirectUrl: "http://127.0.0.1:4620",
      });
      expect(error.message).toContain("https://");
    }),
  );

  it.effect("does not save a key the provider turns down", () =>
    Effect.gen(function* doesNotSaveAKeyThe() {
      fake.failure = {
        status: 401,
        body: { error: "UNAUTHORIZED", message: "Unknown application" },
      };

      const error = yield* s.fails("set_bank_credentials", {
        applicationId: TEST_APP,
        key: TEST_KEY,
        redirectUrl: REDIRECT,
      });
      expect(error._tag).toBe("BankError");
      expect(error).toHaveProperty("code", "UNAUTHORIZED");
      expect((yield* call("bank_status")).configured).toBe(false);
    }),
  );

  it.effect("forgets the key", () =>
    Effect.gen(function* forgetsTheKey() {
      yield* setUp();
      expect(yield* s.call("remove_bank_credentials")).toEqual({ removed: true });
      expect((yield* call("bank_status")).configured).toBe(false);
    }),
  );

  it.effect("asks for a key before anything that reaches the provider", () =>
    Effect.gen(function* asksForAKeyBeforeAnything() {
      const error = yield* Effect.flip(
        call("begin_bank_link", { bank: "Erste Bank", country: "AT" }),
      );
      expect(error._tag).toBe("BankError");
    }),
  );
});

describe("linking", () => {
  beforeEach(setUp);
  it.effect("lists a country's banks with their longest consent in days", () =>
    Effect.gen(function* listsACountrySBanksWith() {
      const banks = yield* s.call("list_banks", { country: "at" });
      expect(banks).toEqual([
        { name: "Erste Bank", country: "AT", maximumConsentDays: 180 },
        { name: "Revolut", country: "AT", maximumConsentDays: 90 },
      ]);
    }),
  );

  it.live("asks for the longest consent the bank gives, as a personal user", () =>
    Effect.gen(function* asksForTheLongestConsentThe() {
      yield* call("begin_bank_link", { bank: "Erste Bank", country: "AT" });
      const auth = present(fake.auths[0]);
      expect(auth.psu_type).toBe("personal");
      expect(auth.redirect_url).toBe(REDIRECT);
      const days =
        (Date.parse(auth.access.valid_until) - (yield* Clock.currentTimeMillis)) / 86_400_000;
      expect(days).toBeGreaterThan(179);
      expect(days).toBeLessThanOrEqual(180);
    }),
  );

  it.effect("refuses a bank the provider does not know", () =>
    Effect.gen(function* refusesABankTheProviderDoes() {
      const error = yield* s.fails("begin_bank_link", { book, bank: "Nope", country: "AT" });
      expect(error._tag).toBe("InvalidRequest");
    }),
  );

  it.effect("refuses an address from another consent", () =>
    Effect.gen(function* refusesAnAddressFromAnotherConsent() {
      yield* call("begin_bank_link", { bank: "Erste Bank", country: "AT" });
      const error = yield* s.fails("complete_bank_link", {
        book,
        redirectUrl: `${REDIRECT}?code=good-code&state=someone-elses`,
      });
      expect(error._tag).toBe("InvalidRequest");
      expect(fake.requests.some((each) => each.path === "/sessions")).toBe(false);
    }),
  );

  it.effect("says what the bank said when consent was refused", () =>
    Effect.gen(function* saysWhatTheBankSaidWhen() {
      yield* call("begin_bank_link", { bank: "Erste Bank", country: "AT" });
      const error = yield* s.fails("complete_bank_link", {
        book,
        redirectUrl: `${REDIRECT}?error=access_denied&error_description=Declined`,
      });
      expect(error.message).toContain("Declined");
    }),
  );

  it.effect("takes a bare code when no address was kept", () =>
    Effect.gen(function* takesABareCodeWhenNo() {
      fake.sessionAccounts = [erste];
      yield* call("begin_bank_link", { bank: "Erste Bank", country: "AT" });
      const connection = yield* call("complete_bank_link", { redirectUrl: "good-code" });
      expect(connection.accounts.map((each) => each.id)).toEqual(["erste-1"]);
    }),
  );

  it.effect("explains an empty consent, a restricted application's usual trap", () =>
    Effect.gen(function* explainsAnEmptyConsentARestricted() {
      fake.sessionAccounts = [];
      yield* call("begin_bank_link", { bank: "Erste Bank", country: "AT" });
      const error = yield* s.fails("complete_bank_link", { book, redirectUrl: "good-code" });
      expect(error.message).toContain("control panel");
    }),
  );

  it.effect(
    "starts a linked account after its latest transaction, so a file's rows are not taken twice",
    () =>
      Effect.gen(function* startsALinkedAccountAfterIts() {
        fake.sessionAccounts = [erste];
        yield* call("begin_bank_link", { bank: "Erste Bank", country: "AT" });
        const connection = yield* call("complete_bank_link", { redirectUrl: "good-code" });
        const account = (yield* call("create_account", { name: "Giro" })).id;
        yield* call("create_transaction", {
          account,
          date: day(5),
          amount: -100,
          payee: "From a file",
        });

        const link = yield* call("link_bank_account", {
          connection: connection.id,
          providerAccount: "erste-1",
          account,
        });
        expect(link.historyStart).toBe(day(4));
      }),
  );

  it.effect("carries links to a new consent by the account's hash, with no duplicates", () =>
    Effect.gen(function* carriesLinksToANewConsent() {
      const [giro] = yield* connect("Erste Bank", [erste], ["Giro"]);
      erste.lines = [line("E1", day(3), -500, "Shop")];
      yield* sync(giro);
      fake.sessionAccounts = [{ ...erste, uid: "erste-2", lines: erste.lines }];
      yield* call("begin_bank_link", { bank: "Erste Bank", country: "AT" });
      yield* call("complete_bank_link", { redirectUrl: "good-code" });
      const status = yield* call("bank_status");
      expect(status.connections).toHaveLength(1);
      expect(status.links[0]).toMatchObject({ account: giro, status: "ok" });
      const result = yield* sync(giro);
      expect(result).toMatchObject({ status: "ok", added: 0, unchanged: 1 });
      expect(present(fake.requests.at(-2)).path).toContain("/accounts/erste-2/");
      expect(yield* rows(present(giro))).toHaveLength(1);
    }),
  );

  it.effect("ends a consent and unlinks its accounts, keeping their transactions", () =>
    Effect.gen(function* endsAConsentAndUnlinksIts() {
      const [giro] = yield* connect("Erste Bank", [erste], ["Giro"]);
      erste.lines = [line("E1", day(3), -500, "Shop")];
      yield* sync(giro);
      const { connections } = yield* call("bank_status");
      yield* call("remove_bank_connection", { id: present(connections[0]).id });
      expect(yield* call("bank_status")).toMatchObject({ connections: [], links: [] });
      expect(fake.requests.some((each) => each.method === "DELETE")).toBe(true);
      expect(yield* rows(present(giro))).toHaveLength(1);
    }),
  );
});

const cardPayment = (id: string, back: number, cents: number, text: string) => ({
  ...line(id, day(back), cents, "x"),
  creditor: null,
  remittance_information: [text],
});

describe("syncing", () => {
  beforeEach(setUp);
  it.effect("imports booked lines through the rules, and a second fetch changes nothing", () =>
    Effect.gen(function* importsBookedLinesThroughTheRules() {
      const [giro] = yield* connect("Erste Bank", [erste], ["Giro"]);
      const group = yield* call("create_category_group", { name: "Living" });
      const food = (yield* call("create_category", { name: "Food", groupId: group.id })).id;
      yield* call("create_rule", {
        conditions: [{ field: "imported_payee", op: "contains", value: "BILLA" }],
        actions: [{ op: "set", field: "category", value: food }],
      });
      erste.lines = [
        line("E1", day(3), -1999, "BILLA DANKT"),
        line("E2", day(2), 435, "Refund", { remittance_information: ["EREF+inv-1", "#42 back"] }),
      ];
      const first = yield* sync(giro);
      expect(first).toMatchObject({ status: "ok", added: 2, updated: 0, unchanged: 0 });
      expect(yield* balance(present(giro))).toBe(-1999 + 435);
      const listed = yield* rows(present(giro));
      expect(listed.map((row) => row.amount).toSorted((a, b) => a - b)).toEqual([-1999, 435]);
      expect(listed.every((row) => row.cleared)).toBe(true);
      const billa = present(listed.find((row) => row.amount === -1999));
      expect(billa.counterpart).toHaveProperty("id");
      const refund = yield* call("get_transaction", {
        id: present(listed.find((row) => row.amount === 435)).transactionId,
      });
      expect(refund.notes).toBe("inv-1 ##42 back");
      const again = yield* sync(giro);
      expect(again).toMatchObject({ status: "ok", added: 0, updated: 0, unchanged: 2 });
      expect(yield* rows(present(giro))).toHaveLength(2);
    }),
  );

  it.effect("asks only for booked lines, and the deep history on a link's first fetch", () =>
    Effect.gen(function* asksOnlyForBookedLinesAnd() {
      const [giro] = yield* connect("Erste Bank", [erste], ["Giro"]);
      yield* sync(giro);
      yield* sync(giro);
      const fetches = fake.requests.filter((each) => each.path.includes("/transactions"));
      expect(present(fetches[0]).path).toContain("transaction_status=BOOK");
      expect(present(fetches[0]).path).toContain("strategy=longest");
      expect(present(fetches[1]).path).not.toContain("strategy=longest");
    }),
  );

  it.effect("follows the provider's pages to the last", () =>
    Effect.gen(function* followsTheProviderSPagesAnd() {
      const [giro] = yield* connect("Erste Bank", [erste], ["Giro"]);
      fake.pageSize = 2;
      erste.lines = Array.from({ length: 5 }, (_, index) =>
        line(`E${index}`, day(5), -(index + 1), "Shop"),
      );
      expect(yield* sync(giro)).toMatchObject({ added: 5 });
    }),
  );

  it.effect("saves nothing when the bank has more pages than a fetch follows, and says so", () =>
    Effect.gen(function* savesNothingWhenTheBankHas() {
      erste.balances = [{ type: "CLBD", amount: "1000.00" }];
      const [giro] = yield* connect("Erste Bank", [erste], ["Giro"]);
      fake.pageSize = 1;
      erste.lines = Array.from({ length: 101 }, (_, index) =>
        line(`E${index}`, day(5), -(index + 1), "Shop"),
      );
      const result = present(yield* sync(giro));
      expect(result).toMatchObject({ status: "failed", added: 0 });
      expect(result.message).toContain("more than 100 pages");
      expect(yield* rows(present(giro))).toEqual([]);
      erste.lines.pop();
      expect(yield* sync(giro, { force: true })).toMatchObject({ status: "ok", added: 100 });
      expect(yield* balance(present(giro))).toBe(100_000);
    }),
  );

  it.effect("saves nothing when the bank repeats a page", () =>
    Effect.gen(function* savesNothingWhenTheBankRepeats() {
      erste.balances = [{ type: "CLBD", amount: "1000.00" }];
      const [giro] = yield* connect("Erste Bank", [erste], ["Giro"]);
      fake.pageSize = 1;
      fake.repeatedKey = "K";
      erste.lines = ["E1", "E2", "E3"].map((id) => line(id, day(5), -100, "Shop"));
      const result = present(yield* sync(giro));
      expect(result).toMatchObject({ status: "failed", added: 0 });
      expect(result.message).toContain("repeated a page");
      expect(yield* rows(present(giro))).toEqual([]);
    }),
  );

  it.effect("leaves out an amount too large to add up, and takes the lines beside it", () =>
    Effect.gen(function* leavesOutAnAmountTooLarge() {
      erste.balances = [{ type: "CLBD", amount: "1000.00" }];
      const [giro] = yield* connect("Erste Bank", [erste], ["Giro"]);
      const amounts = ["900719925474099.93", "9".repeat(400), "99999999999999999999.00"];
      erste.lines = [
        line("E1", day(5), -500, "Shop"),
        ...amounts.map((amount, index) =>
          line(`B${index}`, day(4), -1, "Shop", {
            transaction_amount: { amount, currency: "EUR" },
          }),
        ),
        ...Array.from({ length: 20 }, (_, index) => line(`M${index}`, day(4), -(10 ** 13), "Shop")),
      ];
      expect(yield* sync(giro)).toMatchObject({ added: 21, conflicts: 3 });
      expect(yield* rows(present(giro))).toHaveLength(22);
      expect(yield* balance(present(giro))).toBe(100_000);
    }),
  );

  it.effect("keeps the newest 100 lines it left out, until the link is removed", () =>
    Effect.gen(function* keepsTheNewest100LinesIt() {
      const [giro] = yield* connect("Erste Bank", [erste], ["Giro"]);
      fake.oddLines = Array.from({ length: 60 }, (_, index) => index);
      yield* sync(giro);
      fake.oddLines = Array.from({ length: 60 }, (_, index) => 60 + index);
      yield* sync(giro);
      expect(leftOutLines(present(giro))).toEqual(
        Array.from({ length: 100 }, (_, index) => 20 + index),
      );
      yield* call("unlink_bank_account", { account: present(giro) });
      expect(leftOutLines(present(giro))).toEqual([]);
    }),
  );

  it.effect("takes the readable lines beside one it cannot read, and keeps that one", () =>
    Effect.gen(function* takesTheReadableLinesBesideOne() {
      const [giro] = yield* connect("Erste Bank", [erste], ["Giro"]);
      erste.balances = [{ type: "CLBD", amount: "-5.00" }];
      const good = line("E1", day(5), -500, "Shop");
      const odd: FakeLine = {
        ...line("E2", day(4), -700, "Cafe"),
        // @ts-expect-error -- A bank can send a line that breaks its own contract.
        remittance_information: "one text",
      };
      erste.lines = [odd, good];
      fake.oddLines = [null];
      const result = present(yield* sync(giro));
      expect(result).toMatchObject({ status: "attention", added: 1, conflicts: 2 });
      expect(result.message).toContain("2 lines from the bank could not be taken");
      expect(yield* sync(giro)).toMatchObject({ added: 0, unchanged: 1, conflicts: 2 });
      expect(leftOutLines(present(giro))).toEqual([odd, null]);
      fake.oddLines = [];
      erste.lines = [line("E2", day(4), -700, "Cafe"), good];
      expect(yield* sync(giro)).toMatchObject({ status: "ok", added: 1, message: null });
      expect(yield* balance(present(giro))).toBe(-1200);
    }),
  );

  it.effect("does not take lines from before the link's first day, though a bank sends them", () =>
    Effect.gen(function* doesNotTakeLinesFromBefore() {
      const [giro] = yield* connect("Erste Bank", [erste], ["Giro"]);
      erste.lines = [line("OLD", day(61), -100, "Old"), line("NEW", day(60), -200, "New")];
      expect(yield* sync(giro)).toMatchObject({ added: 1 });
    }),
  );

  it.effect("reads the amount by its digits, not through a float", () =>
    Effect.gen(function* readsTheAmountByItsDigits() {
      const [giro] = yield* connect("Erste Bank", [erste], ["Giro"]);
      erste.lines = [
        {
          ...line("A", day(3), 0, "Shop"),
          credit_debit_indicator: "DBIT",
          transaction_amount: { amount: "19.99", currency: "EUR" },
        },
        {
          ...line("B", day(3), 0, "Shop"),
          credit_debit_indicator: "DBIT",
          transaction_amount: { amount: "4.35", currency: "EUR" },
        },
        {
          ...line("C", day(3), 0, "Shop"),
          credit_debit_indicator: "CRDT",
          transaction_amount: { amount: "1001.1", currency: "EUR" },
        },
      ];
      yield* sync(giro);
      expect(yield* balance(present(giro))).toBe(-1999 - 435 + 100_110);
    }),
  );

  it.effect("finds Revolut's payee in its second remittance line", () =>
    Effect.gen(function* findsRevolutSPayeeInIts() {
      const [main] = yield* connect("Revolut", [revolut], ["Main"]);
      revolut.lines = [
        {
          ...line("R1", day(3), -500, "x"),
          creditor: null,
          remittance_information: ["Card payment", "Spar Wien"],
        },
      ];
      yield* sync(main);
      const row = present((yield* rows(present(main)))[0]);
      const tx = yield* call("get_transaction", { id: row.transactionId });
      expect(tx).toMatchObject({ payee: "Spar Wien", notes: "Card payment" });
    }),
  );

  it.effect("names a card payment's shop without the day and the minute", () =>
    Effect.gen(function* namesACardPaymentSShop() {
      const [giro] = yield* connect("Erste Bank", [erste], ["Giro"]);
      erste.lines = [
        cardPayment("C1", 3, -670, "TABAK TRAFIK 3219  K2   01.11. 22:26"),
        cardPayment("C2", 2, -1150, "TABAK TRAFIK 2362  K2   03.11. 09:45"),
      ];
      yield* sync(giro);
      const found = yield* rows(present(giro));
      const txs = yield* Effect.forEach(
        found,
        (row) => call("get_transaction", { id: row.transactionId }),
        { concurrency: "unbounded" },
      );
      expect(new Set(txs.map((tx) => tx.payee)), "one payee for both purchases").toEqual(
        new Set(["Tabak Trafik"]),
      );
      expect(
        txs.map((tx) => tx.notes).toSorted((a, b) => present(a).localeCompare(present(b))),
        "the bank's text stays in the notes",
      ).toEqual(["TABAK TRAFIK 2362  K2   03.11. 09:45", "TABAK TRAFIK 3219  K2   01.11. 22:26"]);
    }),
  );

  it.effect(
    "takes every line of a booking that shares one id, and the next fetch finds them all",
    () =>
      Effect.gen(function* takesEveryLineOfABooking() {
        const [giro] = yield* connect("Erste Bank", [erste], ["Giro"]);
        erste.lines = [
          cardPayment("AB1", 3, -2124, "Kontoführung"),
          cardPayment("AB1", 3, -2, "Kest"),
          cardPayment("AB1", 3, 6, "Habenzinsen"),
          cardPayment(
            "AB1",
            3,
            0,
            "*** Abschlussbuchung per 30.09.2026 **** Reklamationen bitte binnen 2 Monaten",
          ),
        ];
        expect(yield* sync(giro)).toMatchObject({ added: 4, conflicts: 0 });
        expect(yield* sync(giro)).toMatchObject({
          status: "ok",
          added: 0,
          conflicts: 0,
          unchanged: 4,
        });
        expect(yield* balance(present(giro))).toBe(-2120);
      }),
  );

  it.effect("keeps a renamed payee's name for the shop's later lines", () =>
    Effect.gen(function* keepsARenamedPayeeSName() {
      const [giro] = yield* connect("Erste Bank", [erste], ["Giro"]);
      erste.lines = [cardPayment("C1", 5, -670, "TABAK TRAFIK 3219  K2   01.11. 22:26")];
      yield* sync(giro);
      const payee = (yield* call("list_payees")).find((each) => each.name === "Tabak Trafik");
      yield* call("update_payee", {
        id: present(payee).id,
        name: "Tabak Trafik Mila",
        renameImports: true,
      });
      erste.lines.push(cardPayment("C2", 1, -650, "TABAK TRAFIK 3219  K2   07.11. 19:16"));
      expect(yield* sync(giro, { force: true })).toMatchObject({ added: 1 });
      const names = (yield* call("list_payees")).map((each) => each.name);
      expect(names, "no payee comes back under the old name").not.toContain("Tabak Trafik");
      expect(names).toContain("Tabak Trafik Mila");
    }),
  );

  it.effect("sends a merged payee's later lines to the payee kept", () =>
    Effect.gen(function* sendsAMergedPayeeSLater() {
      const [giro] = yield* connect("Erste Bank", [erste], ["Giro"]);
      erste.lines = [
        cardPayment("C1", 5, -300, "SPAR         2361  K2   24.09. 19:24"),
        cardPayment(
          "C2",
          4,
          -400,
          "POS           3,08 AT  K2   06.05. 16:42 SPAR DANKT 4824 WIEN 1090 040",
        ),
      ];
      yield* sync(giro);
      const payees = yield* call("list_payees");
      const spar = payees.find((each) => each.name === "Spar");
      const dankt = payees.find((each) => each.name === "Spar Dankt");
      yield* call("merge_payees", {
        target: present(spar).id,
        merge: [present(dankt).id],
        renameImports: true,
      });
      erste.lines.push(
        cardPayment(
          "C3",
          1,
          -500,
          "POS           9,10 AT  K2   07.11. 10:02 SPAR DANKT 4230 WIEN 1010 040",
        ),
      );
      yield* sync(giro, { force: true });
      const names = (yield* call("list_payees")).map((each) => each.name);
      expect(names).toContain("Spar");
      expect(names, "the merged name does not come back").not.toContain("Spar Dankt");
    }),
  );

  it.effect("names a merged payee anew, and every name it had sends later lines to it", () =>
    Effect.gen(function* namesAMergedPayeeAnewAnd() {
      const [giro] = yield* connect("Erste Bank", [erste], ["Giro"]);
      erste.lines = [
        cardPayment("C1", 5, -300, "SPAR         2361  K2   24.09. 19:24"),
        cardPayment(
          "C2",
          4,
          -400,
          "POS           3,08 AT  K2   06.05. 16:42 SPAR DANKT 4824 WIEN 1090 040",
        ),
      ];
      yield* sync(giro);
      const payees = yield* call("list_payees");
      const spar = payees.find((each) => each.name === "Spar");
      const dankt = payees.find((each) => each.name === "Spar Dankt");
      const merged = yield* call("merge_payees", {
        target: present(spar).id,
        merge: [present(dankt).id],
        name: "SPAR Supermarkt",
        renameImports: true,
      });

      expect(merged).toMatchObject({
        id: present(spar).id,
        name: "SPAR Supermarkt",
        transactionCount: 2,
      });
      const names = Effect.fnUntraced(function* names() {
        return (yield* call("list_payees")).map((each) => each.name).toSorted();
      });
      yield* call("undo");
      expect(yield* names(), "one undo takes back the merge and the name").toEqual([
        "Spar",
        "Spar Dankt",
      ]);
      yield* call("redo");
      erste.lines.push(
        cardPayment("C3", 1, -500, "SPAR         2361  K2   07.11. 10:02"),
        cardPayment(
          "C4",
          1,
          -600,
          "POS           9,10 AT  K2   07.11. 12:02 SPAR DANKT 4230 WIEN 1010 040",
        ),
      );
      expect(yield* sync(giro, { force: true })).toMatchObject({ added: 2 });
      expect(yield* names(), "neither former name comes back").toEqual(["SPAR Supermarkt"]);
    }),
  );

  it.effect("refuses a merged payee's new name when another payee has it", () =>
    Effect.gen(function* refusesAMergedPayeeSNew() {
      const [giro] = yield* connect("Erste Bank", [erste], ["Giro"]);
      erste.lines = [
        cardPayment("C1", 5, -300, "SPAR         2361  K2   24.09. 19:24"),
        cardPayment("C2", 4, -400, "INTERSPAR    2361  K2   27.08. 15:49"),
      ];
      yield* sync(giro);
      yield* call("create_payee", { name: "Hofer" });
      const payees = yield* call("list_payees");
      const [spar, inter] = ["Spar", "Interspar"].map((name) =>
        payees.find((each) => each.name === name),
      );
      expect(
        (yield* Effect.flip(
          call("merge_payees", {
            target: present(spar).id,
            merge: [present(inter).id],
            name: "Hofer",
          }),
        )).message,
      ).toMatch("There is already a payee named Hofer");
      expect((yield* call("list_payees")).map((each) => each.name).toSorted()).toEqual([
        "Hofer",
        "Interspar",
        "Spar",
      ]);
    }),
  );

  it.effect("merges without touching the rules unless asked", () =>
    Effect.gen(function* mergesWithoutTouchingTheRulesUnless() {
      const [giro] = yield* connect("Erste Bank", [erste], ["Giro"]);
      erste.lines = [
        cardPayment("C1", 5, -300, "SPAR         2361  K2   24.09. 19:24"),
        cardPayment("C2", 4, -400, "INTERSPAR    2361  K2   27.08. 15:49"),
      ];
      yield* sync(giro);
      const payees = yield* call("list_payees");
      const [spar, inter] = ["Spar", "Interspar"].map((name) =>
        payees.find((each) => each.name === name),
      );
      yield* call("merge_payees", { target: present(spar).id, merge: [present(inter).id] });
      expect(yield* call("list_rules")).toHaveLength(0);
    }),
  );

  it.effect("keeps identical lines with no id as two purchases across fetches", () =>
    Effect.gen(function* keepsIdenticalLinesWithNoId() {
      const [giro] = yield* connect("Erste Bank", [erste], ["Giro"]);
      erste.lines = [line(null, day(3), -500, "Shop"), line(null, day(3), -500, "Shop")];
      expect(yield* sync(giro)).toMatchObject({ added: 2 });
      expect(yield* sync(giro)).toMatchObject({ added: 0, unchanged: 2 });
      expect(yield* rows(present(giro))).toHaveLength(2);
    }),
  );

  it.effect("gives a line no number when it cannot be imported", () =>
    Effect.gen(function* givesALineNoNumberWhen() {
      const [giro] = yield* connect("Erste Bank", [erste], ["Giro"]);
      const valid = line(null, day(3), -500, "Shop", { transaction_date: "0001-01-01" });
      erste.lines = [{ ...valid, booking_date: "26/08/2026" }, valid];
      expect(yield* sync(giro)).toMatchObject({ added: 1, conflicts: 1 });
      erste.lines = [valid];
      expect(
        yield* sync(giro),
        "the line keeps its id once the unreadable one is gone",
      ).toMatchObject({ added: 0, unchanged: 1 });
    }),
  );

  it.effect.each(["0001-01-01", "2026-13-99"])(
    "leaves out a line dated %s and takes the others",
    (bookingDate) =>
      Effect.gen(function* leavesOutALineDatedAnd() {
        const [giro] = yield* connect("Erste Bank", [erste], ["Giro"]);
        erste.balances = [{ type: "CLBD", amount: "-7.00" }];
        erste.lines = [
          { ...line("E1", day(3), -500, "Shop"), booking_date: bookingDate },
          line("E2", day(2), -700, "Shop"),
        ];
        expect(yield* sync(giro)).toMatchObject({ status: "attention", added: 1, conflicts: 1 });
        expect(yield* balance(present(giro))).toBe(-700);
      }),
  );

  it.effect("keeps a line's id when the bank corrects the day of another with its reference", () =>
    Effect.gen(function* keepsALineSIdWhen() {
      const [giro] = yield* connect("Erste Bank", [erste], ["Giro"]);
      erste.balances = [{ type: "CLBD", amount: "-5.00" }];
      const good = line("R1", day(3), -500, "Shop");
      const corrected = line("R1", day(2), -700, "Cafe");
      for (const extra of [{}, { value_date: day(4) }]) {
        erste.lines = [good, { ...corrected, ...extra, booking_date: "0001-01-01" }];
        expect(yield* sync(giro, { force: true })).toMatchObject({ conflicts: 1 });
      }
      erste.lines = [good, corrected];
      expect(yield* sync(giro, { force: true })).toMatchObject({ added: 1, conflicts: 0 });
      expect(yield* balance(present(giro))).toBe(-1200);
    }),
  );

  it.effect("keeps a line's id beside one in another currency with its reference", () =>
    Effect.gen(function* keepsALineSIdBeside() {
      const [giro] = yield* connect("Erste Bank", [erste], ["Giro"]);
      const dollars = {
        ...line("R1", day(3), -700, "Shop"),
        transaction_amount: { amount: "7.00", currency: "USD" },
      };
      erste.lines = [line("R1", day(3), -500, "Shop")];
      yield* sync(giro);
      erste.lines = [line("R1", day(3), -500, "Shop"), dollars];
      expect(yield* sync(giro)).toMatchObject({ added: 0, unchanged: 1, conflicts: 1 });
    }),
  );

  it.effect("takes a line without a real booking day on its value day, and keeps it once", () =>
    Effect.gen(function* takesALineWithoutAReal() {
      erste.balances = [{ type: "CLBD", amount: "1000.00" }];
      const [giro] = yield* connect("Erste Bank", [erste], ["Giro"]);
      const late = line("E1", "0001-01-01", -500, "Shop", { value_date: day(5) });
      const unnamed = line(null, "0001-01-01", -300, "Cafe", { value_date: day(6) });
      erste.lines = [late, unnamed];
      expect(yield* sync(giro)).toMatchObject({ status: "ok", added: 2, message: null });
      const held = yield* rows(present(giro));
      expect(held.map((row) => [row.date, row.amount, row.notes])).toEqual([
        [day(5), -500, null],
        [day(6), -300, null],
        [day(7), 100_800, null],
      ]);
      erste.lines = [
        { ...late, booking_date: day(4) },
        { ...unnamed, booking_date: day(4) },
      ];
      expect(yield* sync(giro)).toMatchObject({ added: 0, unchanged: 2 });
    }),
  );

  it.effect("says that the starting balance counts a line it had to leave out", () =>
    Effect.gen(function* saysThatTheStartingBalanceCounts() {
      erste.balances = [{ type: "CLBD", amount: "1000.00" }];
      const [giro] = yield* connect("Erste Bank", [erste], ["Giro"]);
      erste.lines = [line("E1", "0001-01-01", -500, "Shop"), line("E2", day(2), -700, "Shop")];
      const result = present(yield* sync(giro));
      expect(result.message).toContain("The starting balance counts what was left out");
      const start = (yield* rows(present(giro))).find((row) => row.payee === "Starting Balance");
      expect(start).toMatchObject({
        amount: 100_700,
        notes: "Counts 1 line the bank sent that could not be taken",
      });
      expect(present(yield* sync(giro)).message).not.toContain("starting balance");
    }),
  );

  it.effect("keeps two alike lines of a day that come in separate fetches", () =>
    Effect.gen(function* keepsTwoAlikeLinesOfA() {
      const [giro] = yield* connect("Erste Bank", [erste], ["Giro"]);
      for (const id of ["E1", "E2"]) {
        erste.lines = [line(id, day(3), -290, "Subway")];
        expect(yield* sync(giro)).toMatchObject({ added: 1 });
      }
      expect(yield* balance(present(giro))).toBe(-580);
    }),
  );

  it.effect("takes every line of a bank that gives them all one reference", () =>
    Effect.gen(function* takesEveryLineOfABank() {
      const [giro] = yield* connect("Erste Bank", [erste], ["Giro"]);
      const [first, second, third] = [
        line("R", day(30), -450, "Rewe"),
        line("R", day(20), -700, "Aldi"),
        line("R", day(2), -999, "Spar"),
      ];
      for (const lines of [[first], [first, second], [second], [third], [third]]) {
        erste.lines = lines;
        const result = yield* sync(giro, { force: true });
        expect(result).toMatchObject({ status: "ok", dismissed: 0 });
      }
      expect(yield* balance(present(giro))).toBe(-2149);
    }),
  );

  it.effect("finds a line an older version stored under the plain reference", () =>
    Effect.gen(function* findsALineAnOlderVersion() {
      const [giro] = yield* connect("Erste Bank", [erste], ["Giro"]);
      const good = line("R1", day(5), -450, "Rewe");
      const unreadable = {
        ...line("R1", day(4), -700, "Aldi"),
        transaction_amount: { amount: "n/a", currency: "EUR" },
      };
      erste.lines = [good];
      yield* sync(giro);
      const file = new DatabaseSync(s.path.join(s.home, "books", `${book}.sqlite`));
      file.exec("DELETE FROM imported_rows");
      file.close();
      erste.lines = [good, unreadable];
      expect(yield* sync(giro)).toMatchObject({ added: 0, dismissed: 0, conflicts: 1 });
      erste.lines = [good, line("R1", day(5), -450, "Aldi")];
      expect(yield* sync(giro)).toMatchObject({ added: 1, unchanged: 1 });
      expect(yield* balance(present(giro))).toBe(-900);
    }),
  );

  it.effect("takes a line for the row a file dated days earlier, and the other way round", () =>
    Effect.gen(function* takesALineForTheRow() {
      const [giro] = yield* connect("Erste Bank", [erste], ["Giro"]);
      const filed = (...days: readonly number[]) => ({
        account: present(giro),
        fileName: "bank.csv",
        content: ["Date,Payee,Amount", ...days.map((back) => `${day(back)},Rewe,-4.50`)].join("\n"),
      });
      yield* call("import_transactions", filed(22));
      erste.lines = [line("E1", day(20), -450, "Rewe"), line("E2", day(10), -450, "Rewe")];
      expect(yield* sync(giro)).toMatchObject({ status: "ok", added: 1, updated: 1 });
      const again = yield* call("import_transactions", filed(22, 12));
      expect(again.rows.map((row) => row.status)).toEqual(["duplicate", "duplicate"]);
      expect(yield* balance(present(giro))).toBe(-900);
    }),
  );

  it.effect("says so when a new line may be one a file gave on another day", () =>
    Effect.gen(function* saysSoWhenANewLine() {
      const [giro] = yield* connect("Erste Bank", [erste], ["Giro"]);
      yield* call("import_transactions", {
        account: present(giro),
        rows: [{ date: day(20), amount: -450, payee: "Rewe" }],
      });
      erste.lines = [line("E1", day(19), -450, "Rewe")];
      expect(yield* sync(giro)).toMatchObject({ status: "ok", updated: 1 });
      erste.lines = [...erste.lines, line("E2", day(17), -450, "Rewe")];
      const result = present(yield* sync(giro));
      expect(result).toMatchObject({ status: "attention", added: 1, conflicts: 0 });
      expect(result.message).toContain("1 new line may already be here");
      expect(yield* sync(giro)).toMatchObject({ status: "attention", message: result.message });
      const double = present((yield* rows(present(giro))).find((row) => row.date === day(17)));
      yield* call("delete_transactions", { ids: [double.transactionId] });
      expect(yield* sync(giro)).toMatchObject({ status: "ok", message: null });
    }),
  );

  it.effect("takes a line the bank sends twice once", () =>
    Effect.gen(function* takesALineTheBankSends() {
      const [giro] = yield* connect("Erste Bank", [erste], ["Giro"]);
      erste.balances = [{ type: "CLBD", amount: "-5.00" }];
      erste.lines = [line("E1", day(3), -500, "Shop"), line("E1", day(3), -500, "Shop")];
      expect(yield* sync(giro)).toMatchObject({ added: 1, unchanged: 1 });
      expect(yield* balance(present(giro))).toBe(-500);
    }),
  );

  it.effect("leaves a row alone when its id comes back with another amount", () =>
    Effect.gen(function* leavesARowAloneWhenIts() {
      const [giro] = yield* connect("Erste Bank", [erste], ["Giro"]);
      erste.lines = [line("E1", day(3), -500, "Shop")];
      yield* sync(giro);
      erste.lines = [line("E1", day(3), -999, "Someone else")];
      const result = yield* sync(giro);
      expect(result).toMatchObject({ status: "attention", added: 0, conflicts: 1 });
      expect(yield* balance(present(giro))).toBe(-500);
      expect(present((yield* call("bank_status")).links[0]).status).toBe("attention");
    }),
  );

  it.effect("flags a line in another currency instead of booking it as cents of this one", () =>
    Effect.gen(function* flagsALineInAnotherCurrency() {
      const [giro] = yield* connect("Erste Bank", [erste], ["Giro"]);
      erste.lines = [
        {
          ...line("E1", day(3), -500, "Shop"),
          transaction_amount: { amount: "5.00", currency: "USD" },
        },
      ];
      expect(yield* sync(giro)).toMatchObject({ status: "attention", added: 0, conflicts: 1 });
    }),
  );

  it.effect(
    "sets the starting balance of an account it created, so the balance is the bank's",
    () =>
      Effect.gen(function* setsTheStartingBalanceOfAn() {
        erste.balances = [{ type: "CLBD", amount: "1000.00" }];
        const [giro] = yield* connect("Erste Bank", [erste], ["Giro"]);
        erste.lines = [line("E1", day(3), -2500, "Shop")];
        yield* sync(giro);
        expect(yield* balance(present(giro))).toBe(100_000);
        const { links } = yield* call("bank_status");
        expect(links[0]).toMatchObject({
          bankBalance: 100_000,
          bankBalanceType: "CLBD",
          bankBalanceBooked: true,
          cleared: 100_000,
        });
      }),
  );

  it.effect("does not touch the balance of an account that already holds transactions", () =>
    Effect.gen(function* doesNotTouchTheBalanceOf() {
      erste.balances = [{ type: "CLBD", amount: "1000.00" }];
      fake.sessionAccounts = [erste];
      yield* call("begin_bank_link", { bank: "Erste Bank", country: "AT" });
      const connection = yield* call("complete_bank_link", { redirectUrl: "good-code" });
      const account = (yield* call("create_account", { name: "Giro", balance: 5000 })).id;
      yield* call("link_bank_account", {
        connection: connection.id,
        providerAccount: "erste-1",
        account,
      });
      yield* sync(account);
      expect(yield* balance(account)).toBe(5000);
    }),
  );
});

const lastFetched = (back: number) => {
  const file = new DatabaseSync(s.path.join(s.home, "books", `${book}.sqlite`));
  file
    .prepare("UPDATE bank_links SET last_synced_at = ?, history_start = ?")
    .run(Date.parse(`${day(back)}T12:00:00Z`), Number(day(300).replaceAll("-", "")));
  file.close();
};

describe("a first fetch that got no balance", () => {
  let giro: string;

  const firstFetch = Effect.gen(function* firstFetch() {
    yield* setUp();
    erste.balances = [{ type: "CLBD", amount: "1000.00" }];
    erste.lines = [line("E1", day(30), -500, "Shop")];
    [giro] = yield* connect("Erste Bank", [erste], ["Giro"]);
    fake.balancesFail = true;
    return present(yield* sync(giro));
  });

  const started = Effect.fnUntraced(function* started() {
    return (yield* rows(giro)).filter((row) => row.payee === "Starting Balance");
  });

  it.effect("says so on every fetch, until one brings the balance and sets the start", () =>
    Effect.gen(function* saysSoUntilOneBringsIt() {
      const first = yield* firstFetch;
      expect(first).toMatchObject({ status: "attention", added: 1 });
      expect(first.message).toContain("no starting balance");
      expect(yield* started()).toEqual([]);
      expect(present(yield* sync(giro)).message).toBe(first.message);
      expect(
        present(fake.requests.findLast((each) => each.path.includes("/transactions"))).path,
        "the lines are in already, so it asks for no whole history again",
      ).not.toContain("strategy=longest");

      fake.balancesFail = false;
      erste.lines.push(line("E2", day(1), -700, "Shop"));
      expect(yield* sync(giro)).toMatchObject({ status: "ok", message: null, added: 1 });
      expect(yield* started()).toMatchObject([{ amount: 101_200, date: day(31) }]);
      expect(yield* balance(giro)).toBe(100_000);

      erste.balances = [{ type: "CLBD", amount: "900.00" }];
      yield* sync(giro);
      expect(yield* balance(giro), "it is set once").toBe(100_000);
    }),
  );

  it.effect("sets it when the later fetch brings no new line", () =>
    Effect.gen(function* setsItWithNoNewLine() {
      yield* firstFetch;
      fake.balancesFail = false;
      expect(yield* sync(giro)).toMatchObject({ status: "ok", added: 0 });
      expect(yield* balance(giro)).toBe(100_000);
    }),
  );

  it.effect("dates it before the oldest line, though the bank no longer sends that one", () =>
    Effect.gen(function* datesItBeforeTheOldest() {
      yield* firstFetch;
      fake.balancesFail = false;
      erste.lines = [line("E2", day(1), -700, "Shop")];
      yield* sync(giro);
      expect(yield* started()).toMatchObject([{ amount: 101_200, date: day(31) }]);
    }),
  );

  it.effect("leaves the account alone once it holds what the bank did not send", () =>
    Effect.gen(function* leavesAPersonsOwnAlone() {
      yield* firstFetch;
      yield* call("create_transaction", {
        account: giro,
        date: day(0),
        amount: -4000,
        payee: "Not booked yet",
      });
      fake.balancesFail = false;
      const gaveUp = present(yield* sync(giro));
      expect(gaveUp).toMatchObject({ status: "attention", bankBalance: 100_000 });
      expect(gaveUp.message).toContain("add the difference by hand");
      expect(yield* started()).toEqual([]);
      expect(yield* balance(giro)).toBe(-4500);
      expect(yield* sync(giro), "it is said once").toMatchObject({ status: "ok", message: null });
    }),
  );

  it.effect("leaves the account alone once a file brought it rows with ids of their own", () =>
    Effect.gen(function* leavesAFilesRowsAlone() {
      yield* firstFetch;
      yield* call("import_transactions", {
        account: giro,
        rows: [{ date: day(50), amount: -300, payee: "Filed", importedId: "F1" }],
      });
      fake.balancesFail = false;
      yield* sync(giro);
      expect(yield* started()).toEqual([]);
    }),
  );

  it.effect("does not set it over days the bank did not give", () =>
    Effect.gen(function* doesNotSetItOverAGap() {
      yield* firstFetch;
      lastFetched(200);
      fake.balancesFail = false;
      erste.lines = [line("E2", day(1), -700, "Shop")];
      const result = present(yield* sync(giro));
      expect(result.message).toContain("The bank gave nothing from");
      expect(result.message).toContain("add the difference by hand");
      expect(yield* started()).toEqual([]);
      const file = new DatabaseSync(s.path.join(s.home, "books", `${book}.sqlite`));
      file.exec(`UPDATE bank_links SET missed_at = missed_at - ${8 * 86_400_000}`);
      file.close();
      expect(yield* sync(giro)).toMatchObject({ status: "ok", message: null });
      expect(yield* started(), "nor once the days are no longer named").toEqual([]);
    }),
  );

  it.effect.each<{ readonly given: FakeAccount["balances"] }>([
    { given: [{ type: "ITAV", amount: "900.00" }] },
    { given: [{ type: "CLBD", amount: "900.00", currency: "USD" }] },
    { given: [] },
  ])("keeps waiting while the bank gives no booked balance of its currency: %j", ({ given = [] }) =>
    Effect.gen(function* keepsWaiting() {
      const first = yield* firstFetch;
      fake.balancesFail = false;
      erste.balances = given;
      expect(yield* sync(giro)).toMatchObject({ status: "attention", message: first.message });
      expect(yield* started()).toEqual([]);
      erste.balances = [{ type: "CLBD", amount: "1000.00" }];
      expect(yield* sync(giro)).toMatchObject({ status: "ok", message: null });
      expect(yield* balance(giro)).toBe(100_000);
    }),
  );

  it.effect("waits on through a transaction entered and deleted again", () =>
    Effect.gen(function* waitsThroughAnEntry() {
      yield* firstFetch;
      const { id } = yield* call("create_transaction", {
        account: giro,
        date: day(1),
        amount: -4000,
      });
      expect(present(yield* sync(giro)).message).toContain("no starting balance");
      yield* call("delete_transactions", { ids: [id] });
      fake.balancesFail = false;
      yield* sync(giro);
      expect(yield* balance(giro)).toBe(100_000);
    }),
  );

  it.effect("sets it when the same fetch brings the line of what was entered by hand", () =>
    Effect.gen(function* setsItOnceTheLineIsHere() {
      yield* firstFetch;
      yield* call("create_transaction", {
        account: giro,
        date: day(1),
        amount: -700,
        payee: "Shop",
      });
      erste.lines.push(line("E2", day(1), -700, "Shop"));
      fake.balancesFail = false;
      expect(yield* sync(giro)).toMatchObject({ status: "ok", message: null, updated: 1 });
      expect(yield* balance(giro)).toBe(100_000);
    }),
  );

  it.effect("goes on with new lines at a bank that refuses its whole history a second time", () =>
    Effect.gen(function* goesOnWithNewLines() {
      yield* firstFetch;
      fake.longestRefusal = { status: 400, body: { error: "ASPSP_ERROR", message: "No" } };
      erste.lines.push(line("E2", day(1), -700, "Shop"));
      expect(yield* sync(giro)).toMatchObject({ status: "attention", added: 1 });
    }),
  );

  it.effect("says nothing for an account that held transactions before", () =>
    Effect.gen(function* saysNothingForAnAccountWithItsOwn() {
      yield* setUp();
      [giro] = yield* connect("Erste Bank", [erste], ["Giro"]);
      yield* call("create_transaction", { account: giro, date: day(9), amount: 100, payee: "A" });
      fake.balancesFail = true;
      expect(yield* sync(giro)).toMatchObject({ status: "ok", message: null });
    }),
  );
});

describe("an account not fetched for longer than a bank gives by default", () => {
  beforeEach(setUp);
  let giro: string;

  const fetchedLongAgo = Effect.gen(function* fetchedLongAgo() {
    [giro] = yield* connect("Erste Bank", [erste], ["Giro"]);
    lastFetched(201);
    erste.lines = [line("E1", day(205), -500, "Shop")];
    yield* sync(giro, { force: true });
    lastFetched(200);
  });

  it.effect("is asked for every day since, and says nothing when the bank gives them", () =>
    Effect.gen(function* isAskedForEveryDay() {
      yield* fetchedLongAgo;
      erste.lines.push(line("E2", day(150), -700, "Shop"), line("E3", day(2), -900, "Shop"));
      expect(yield* sync(giro)).toMatchObject({ status: "ok", message: null, added: 2 });
      const { path } = present(
        fake.requests.findLast((each) => each.path.includes("/transactions")),
      );
      expect(path).toContain(`date_from=${day(205)}`);
      expect(path, "a bank that gives less answers with what it has").toContain("strategy=longest");
      yield* sync(giro);
      expect(present(fake.requests.at(-2)).path).toContain(`date_from=${day(89)}`);
    }),
  );

  it.effect("takes the last 89 days when the bank refuses more, and names the days before", () =>
    Effect.gen(function* takesThePlainWindow() {
      yield* fetchedLongAgo;
      erste.lines = [line("E3", day(2), -900, "Shop")];
      fake.longestRefusal = { status: 400, body: { error: "ASPSP_ERROR", message: "No" } };
      const result = present(yield* sync(giro));
      expect(result).toMatchObject({ status: "attention", added: 1 });
      expect(result.message).toContain(`from ${day(200)} to ${day(90)}`);
      const { path } = present(
        fake.requests.findLast((each) => each.path.includes("/transactions")),
      );
      expect(path).toContain(`date_from=${day(89)}`);
    }),
  );

  it.effect.each([
    ["ASPSP_RATE_LIMIT_EXCEEDED", 429, "rate_limited"],
    ["EXPIRED_SESSION", 401, "reauth_required"],
  ] as const)("asks no second time after %s", ([error, status, expected]) =>
    Effect.gen(function* asksNoSecondTime() {
      yield* fetchedLongAgo;
      const before = fake.requests.length;
      fake.longestRefusal = { status, body: { error, message: "No" } };
      expect(yield* sync(giro)).toMatchObject({ status: expected, added: 0 });
      const asked = fake.requests.slice(before);
      expect(asked.filter((each) => each.path.includes("/transactions"))).toHaveLength(1);
    }),
  );

  it.effect("does not doubt a line that a file in the gap brought first", () =>
    Effect.gen(function* doesNotDoubtAFiledLine() {
      yield* fetchedLongAgo;
      yield* call("import_transactions", {
        account: giro,
        rows: [{ date: day(152), amount: -777, payee: "Card payment 77" }],
      });
      erste.lines.push(line("E2", day(150), -777, "Bakery"));
      expect(yield* sync(giro)).toMatchObject({ status: "ok", message: null, updated: 1 });
      expect(yield* sync(giro)).toMatchObject({ status: "ok", message: null });
    }),
  );

  it.effect("forgets missed days that a clock running ahead dated in the future", () =>
    Effect.gen(function* forgetsTheFuture() {
      yield* fetchedLongAgo;
      erste.lines = [line("E3", day(80), -900, "Shop")];
      yield* sync(giro);
      const file = new DatabaseSync(s.path.join(s.home, "books", `${book}.sqlite`));
      file.exec(`UPDATE bank_links SET missed_at = missed_at + ${300 * 86_400_000}`);
      file.close();
      expect(yield* sync(giro)).toMatchObject({ status: "ok", message: null });
    }),
  );

  it.effect("names the days the bank did not give, for a week", () =>
    Effect.gen(function* namesTheDays() {
      yield* fetchedLongAgo;
      erste.lines = [line("E3", day(80), -900, "Shop")];
      const result = present(yield* sync(giro));
      expect(result).toMatchObject({ status: "attention", added: 1 });
      expect(result.message).toContain(`from ${day(200)} to ${day(90)}`);
      expect(present(yield* sync(giro)).message, "the next fetch still says so").toBe(
        result.message,
      );
      const file = new DatabaseSync(s.path.join(s.home, "books", `${book}.sqlite`));
      file.exec(`UPDATE bank_links SET missed_at = missed_at - ${8 * 86_400_000}`);
      file.close();
      expect(yield* sync(giro)).toMatchObject({ status: "ok", message: null });
    }),
  );
});

describe("what a person did stays done", () => {
  beforeEach(setUp);
  it.effect("leaves out a deleted line until it is restored", () =>
    Effect.gen(function* leavesOutADeletedLineUntil() {
      const [giro] = yield* connect("Erste Bank", [erste], ["Giro"]);
      erste.lines = [line("E1", day(3), -500, "Shop")];
      yield* sync(giro);
      const row = present((yield* rows(present(giro)))[0]);
      yield* call("delete_transactions", { ids: [row.transactionId] });
      expect(yield* sync(giro)).toMatchObject({ added: 0, dismissed: 1 });
      expect(yield* rows(present(giro))).toHaveLength(0);
      expect(yield* call("list_dismissed_imports", { account: giro })).toEqual([
        { importedId: "E1", date: day(3), amount: -500, payee: "Shop" },
      ]);
      expect(
        yield* call("restore_dismissed_imports", { account: giro, importedIds: ["E1"] }),
      ).toEqual({ restored: 1 });
      expect(yield* rows(present(giro)), "back from the kept line, with no fetch").toHaveLength(1);
      expect(yield* sync(giro)).toMatchObject({ added: 0, unchanged: 1 });
      expect(yield* call("list_dismissed_imports", { account: giro })).toEqual([]);
    }),
  );

  it.effect("leaves out a deleted line that has no id, and still takes a new one beside it", () =>
    Effect.gen(function* leavesOutADeletedLineThat() {
      const [giro] = yield* connect("Erste Bank", [erste], ["Giro"]);
      erste.lines = [line(null, day(3), -500, "Shop")];
      yield* sync(giro);
      const row = present((yield* rows(present(giro)))[0]);
      yield* call("delete_transactions", { ids: [row.transactionId] });
      erste.lines = [line(null, day(3), -500, "Shop"), line(null, day(3), -500, "Bakery")];
      expect(yield* sync(giro)).toMatchObject({ added: 1, dismissed: 1 });
      const bakery = present((yield* rows(present(giro)))[0]);
      expect((yield* call("get_transaction", { id: bakery.transactionId })).payee).toBe("Bakery");
      const [dismissed] = yield* call("list_dismissed_imports", { account: giro });
      expect(dismissed).toMatchObject({ date: day(3), amount: -500, payee: "Shop" });
      expect(yield* sync(giro)).toMatchObject({ added: 0, dismissed: 1, unchanged: 1 });
    }),
  );

  it.effect("leaves out one deleted line of two identical ones with no id", () =>
    Effect.gen(function* leavesOutOneDeletedLineOf() {
      const [giro] = yield* connect("Erste Bank", [erste], ["Giro"]);
      erste.lines = [line(null, day(3), -500, "Shop"), line(null, day(3), -500, "Shop")];
      yield* sync(giro);
      const first = present((yield* rows(present(giro)))[0]);
      yield* call("delete_transactions", { ids: [first.transactionId] });
      expect(yield* sync(giro)).toMatchObject({ added: 0, dismissed: 1, unchanged: 1 });
      expect(yield* rows(present(giro))).toHaveLength(1);
      expect(yield* balance(present(giro))).toBe(-500);
    }),
  );

  it.effect("leaves out what undo took back, and redo still brings it", () =>
    Effect.gen(function* leavesOutWhatUndoTookBack() {
      const [giro] = yield* connect("Erste Bank", [erste], ["Giro"]);
      erste.lines = [line("E1", day(3), -500, "Shop")];
      yield* sync(giro);
      yield* call("undo");
      expect(yield* rows(present(giro))).toHaveLength(0);
      expect(yield* sync(giro)).toMatchObject({ added: 0, dismissed: 1 });
      expect(yield* rows(present(giro))).toHaveLength(0);
      expect(yield* call("redo")).toEqual({ done: true });
      expect(yield* rows(present(giro))).toHaveLength(1);
      expect(yield* sync(giro)).toMatchObject({ added: 0, unchanged: 1 });
    }),
  );

  it.effect("a fetch that changes nothing keeps what can be redone", () =>
    Effect.gen(function* aFetchThatChangesNothingKeeps() {
      const [giro] = yield* connect("Erste Bank", [erste], ["Giro"]);
      erste.lines = [line("E1", day(3), -500, "Shop")];
      yield* sync(giro);
      yield* call("create_transaction", { account: giro, date: day(1), amount: -1, payee: "Mine" });
      yield* call("undo");
      yield* sync(giro);
      expect(yield* call("redo")).toEqual({ done: true });
      expect(yield* rows(present(giro))).toHaveLength(2);
    }),
  );

  it.effect("keeps a person's category and payee on a line fetched again", () =>
    Effect.gen(function* keepsAPersonSCategoryAnd() {
      const [giro] = yield* connect("Erste Bank", [erste], ["Giro"]);
      erste.lines = [line("E1", day(3), -500, "SHOP GMBH")];
      yield* sync(giro);
      const row = present((yield* rows(present(giro)))[0]);
      yield* call("update_transaction", { id: row.transactionId, payee: "My shop" });
      yield* sync(giro);
      const tx = yield* call("get_transaction", { id: row.transactionId });
      expect(tx.payee).toBe("My shop");
    }),
  );

  it.effect("does not change a reconciled transaction", () =>
    Effect.gen(function* doesNotChangeAReconciledTransaction() {
      const [giro] = yield* connect("Erste Bank", [erste], ["Giro"]);
      erste.lines = [line("E1", day(3), -500, "Shop")];
      yield* sync(giro);
      yield* call("reconcile_account", { id: giro, balance: -500 });
      erste.lines = [line("E1", day(3), -500, "Renamed by the bank")];
      expect(yield* sync(giro)).toMatchObject({ added: 0 });
      const row = present((yield* rows(present(giro)))[0]);
      expect(row).toMatchObject({ reconciled: true, amount: -500, payee: "Shop" });
      expect(yield* balance(present(giro))).toBe(-500);
    }),
  );

  it.effect("matches a line to one entered by hand", () =>
    Effect.gen(function* matchesALineToOneEntered() {
      const [giro] = yield* connect("Erste Bank", [erste], ["Giro"]);
      yield* call("create_transaction", {
        account: giro,
        date: day(4),
        amount: -500,
        payee: "Mine",
      });
      erste.lines = [line("E1", day(3), -500, "Shop")];
      expect(yield* sync(giro)).toMatchObject({ added: 0, updated: 1 });
      expect(yield* rows(present(giro))).toHaveLength(1);
    }),
  );
});

const ageSeenLines = (days: number) => {
  const file = new DatabaseSync(s.path.join(s.home, "books", `${book}.sqlite`));
  file.prepare("UPDATE seen_imports SET first_seen_at = first_seen_at - ?").run(days * 86_400_000);
  file.close();
};

const linkAgain = Effect.fnUntraced(function* linkAgain(account: string, back: number) {
  const { links } = yield* call("bank_status");
  const { connection, providerAccount } = present(links.find((each) => each.account === account));
  yield* call("unlink_bank_account", { account });
  yield* call("link_bank_account", {
    connection,
    providerAccount,
    account,
    historyStart: day(back),
  });
});

const coffee = (id: string, back = 3, party = "Cafe", cents = -350) =>
  line(id, day(back), cents, party);

describe("a purchase a file gave with an id of its own", () => {
  beforeEach(setUp);

  let giro: string;

  const linked = Effect.gen(function* linked() {
    giro = present((yield* connect("Erste Bank", [erste], ["Giro"]))[0]);
  });

  const filed = (...purchases: readonly (readonly [string, number, number, string])[]) =>
    call("import_transactions", {
      account: giro,
      rows: purchases.map(([importedId, back, amount, payee]) => ({
        importedId,
        date: day(back),
        amount,
        payee,
      })),
    });

  const rowOf = Effect.fnUntraced(function* rowOf(back: number, payee: string) {
    return present(
      (yield* rows(giro)).find((each) => each.date === day(back) && each.payee === payee),
    ).transactionId;
  });

  const drop = Effect.fnUntraced(function* drop(back: number, payee: string) {
    yield* call("delete_transactions", { ids: [yield* rowOf(back, payee)] });
  });

  const comesInAndIsNamed = Effect.fnUntraced(function* comesInAndIsNamed(
    lines: readonly FakeLine[],
    total: number,
  ) {
    erste.lines = [...lines];
    const result = present(yield* sync(giro));
    expect(result).toMatchObject({ status: "attention", added: 1, updated: 0 });
    expect(result.message).toContain("1 new line may already be here from a file:");
    expect(yield* rows(giro)).toHaveLength(total);
    return result.message;
  });

  it.effect("stays beside the bank's line, and the sync names both until they are seen to", () =>
    Effect.gen(function* namesBoth() {
      yield* linked;
      yield* filed(["FIT1", 30, -777, "Bakery"], ["FIT2", 20, -888, "Shop"]);
      erste.lines = [line("E2", day(30), -777, "Bakery"), line("E3", day(20), -888, "Shop")];
      const result = present(yield* sync(giro));
      expect(result).toMatchObject({ status: "attention", added: 2, updated: 0 });
      expect(result.message).toContain("2 new lines");
      expect(result.message).toContain(
        `-7.77 on ${day(30)}; -8.88 on ${day(20)}. Look for a double`,
      );
      expect(result.message, "no text from the bank").not.toMatch(/Bakery|Shop/u);
      expect(yield* sync(giro)).toMatchObject({ added: 0, message: result.message });
      const again = yield* filed(["FIT1", 30, -777, "Bakery"], ["FIT2", 20, -888, "Shop"]);
      expect(again.rows.map((row) => row.status)).toEqual(["duplicate", "duplicate"]);
      ageSeenLines(8);
      expect(yield* sync(giro)).toMatchObject({ status: "ok", message: null });
      expect(yield* rows(giro)).toHaveLength(4);
    }),
  );

  it.effect("names three lines and counts the rest", () =>
    Effect.gen(function* namesThree() {
      yield* linked;
      yield* filed(["FIT1", 3, -350, "Cafe"]);
      erste.lines = ["E1", "E2", "E3", "E4"].map((id) => coffee(id));
      const result = present(yield* sync(giro));
      expect(result.message).toContain("4 new lines");
      expect(result.message).toContain("; 1 more.");
    }),
  );

  it.effect.each(["bank", "file"] as const)(
    "is one row once the two are merged, keeping the %s's copy",
    (kept) =>
      Effect.gen(function* isOneOnceMerged() {
        yield* linked;
        yield* filed(["FIT1", 4, -350, "Cafe"]);
        erste.lines = [coffee("E1")];
        yield* sync(giro);
        const file = yield* rowOf(4, "Cafe");
        const bank = yield* rowOf(3, "Cafe");
        yield* call(
          "merge_transactions",
          kept === "bank" ? { keep: bank, drop: file } : { keep: file, drop: bank },
        );
        expect(yield* sync(giro)).toMatchObject({ status: "ok", added: 0, message: null });
        expect(yield* rows(giro)).toHaveLength(1);
      }),
  );

  it.effect.each([{ back: 3 }, { back: 4 }])(
    "is no longer named once the row of day -$back is deleted",
    ({ back }) =>
      Effect.gen(function* isNoLongerNamed() {
        yield* linked;
        yield* filed(["FIT1", 4, -350, "Cafe"]);
        yield* comesInAndIsNamed([coffee("E1")], 2);
        yield* drop(back, "Cafe");
        expect(yield* sync(giro)).toMatchObject({ status: "ok", added: 0, message: null });
        expect(yield* rows(giro)).toHaveLength(1);
      }),
  );

  it.effect("is named a day apart under another payee text", () =>
    Effect.gen(function* isNamedUnderAnotherText() {
      yield* linked;
      yield* filed(["FIT1", 3, -350, "SPAR DANKT 4711"]);
      yield* comesInAndIsNamed([coffee("E1", 2, "Spar")], 2);
    }),
  );

  it.effect.each([
    { booked: 4, party: "Cafe", cents: -350, next: 3 },
    { booked: 3, party: "Spar", cents: -350, next: 3 },
    { booked: 8, party: "Spar", cents: -350, next: 3 },
    { booked: 3, party: "Cafe", cents: -400, next: 3 },
  ])("keeps a purchase made after its double was deleted: %j", ({ booked, party, cents, next }) =>
    Effect.gen(function* keepsAfterADeletedDouble() {
      yield* linked;
      yield* filed(["FIT1", 3, -350, "Cafe"]);
      const first = coffee("EA", booked, party, cents);
      erste.lines = [first];
      expect(yield* sync(giro)).toMatchObject({ added: 1, updated: 0 });
      yield* drop(booked, party);
      yield* comesInAndIsNamed([first, coffee("EB", next)], 2);
    }),
  );

  it.effect("keeps a purchase after a line booked 9 days away was deleted", () =>
    Effect.gen(function* keepsAfterALineFarAway() {
      yield* linked;
      yield* filed(["FIT1", 12, -350, "Cafe"]);
      erste.lines = [coffee("EA")];
      expect(yield* sync(giro)).toMatchObject({ status: "ok", added: 1, updated: 0 });
      yield* drop(3, "Cafe");
      yield* comesInAndIsNamed([coffee("EA"), coffee("EB", 12)], 2);
    }),
  );

  it.effect("keeps a purchase after its double was undone and the row's day edited", () =>
    Effect.gen(function* keepsAfterAnUndoneDouble() {
      yield* linked;
      yield* filed(["FIT1", 30, -350, "Cafe"]);
      erste.lines = [coffee("EA", 30)];
      yield* sync(giro);
      yield* call("undo");
      yield* call("update_transaction", { id: yield* rowOf(30, "Cafe"), date: day(6) });
      yield* comesInAndIsNamed([coffee("EA", 30), coffee("EB", 6)], 2);
    }),
  );

  it.effect("keeps a purchase beside a row entered by hand that the file took", () =>
    Effect.gen(function* keepsBesideAHandEnteredRow() {
      yield* linked;
      yield* call("create_transaction", { account: giro, date: day(5), amount: -350 });
      yield* filed(["FIT1", 3, -350, "Cafe"]);
      yield* comesInAndIsNamed([coffee("EA")], 2);
      yield* drop(3, "Cafe");
      yield* comesInAndIsNamed([coffee("EA"), coffee("EB", 5)], 2);
    }),
  );

  it.effect("keeps a real purchase alike one both the bank and a file gave", () =>
    Effect.gen(function* keepsARealSecondPurchase() {
      yield* linked;
      erste.lines = [coffee("E1")];
      yield* sync(giro);
      yield* filed(["FIT1", 3, -350, "Cafe"]);
      erste.lines = [coffee("E1"), coffee("E2")];
      const result = present(yield* sync(giro));
      expect(result).toMatchObject({ status: "attention", added: 1, updated: 0 });
      expect(result.message, "the first may be the file's purchase too").toContain("2 new lines");
      expect(yield* rows(giro)).toHaveLength(3);
    }),
  );

  it.effect("names a line that is let back beside it", () =>
    Effect.gen(function* namesALineLetBack() {
      yield* linked;
      erste.lines = [coffee("EA"), coffee("EB")];
      yield* sync(giro);
      yield* call("delete_transactions", { ids: (yield* rows(giro)).map((r) => r.transactionId) });
      yield* filed(["FIT1", 3, -350, "Cafe"]);
      yield* call("restore_dismissed_imports", { account: giro, importedIds: ["EA"] });
      const result = present(yield* sync(giro));
      expect(result).toMatchObject({ status: "attention", added: 0 });
      expect(result.message).toContain("1 new line may already be here from a file:");
      expect(yield* rows(giro)).toHaveLength(2);
    }),
  );

  it.effect("does not count a line that matched a row already there", () =>
    Effect.gen(function* doesNotCountAMatch() {
      yield* linked;
      yield* filed(["FIT1", 9, -350, "Cafe"]);
      yield* call("create_transaction", { account: giro, date: day(3), amount: -350 });
      erste.lines = [coffee("E1")];
      expect(yield* sync(giro)).toMatchObject({ status: "ok", updated: 1, message: null });
    }),
  );

  it.effect("names no line of another account that took one with the same id", () =>
    Effect.gen(function* namesNoOtherAccountsLine() {
      const [first, second] = yield* connect("Erste Bank", [erste, revolut], ["Giro", "Savings"]);
      giro = present(second);
      yield* filed(["FIT1", 3, -350, "Cafe"]);
      erste.lines = [coffee("E1")];
      revolut.lines = [coffee("E1")];
      expect(present(yield* sync(second)).message).toContain("1 new line may already be here");
      expect(yield* sync(first)).toMatchObject({ status: "ok", message: null, added: 1 });
    }),
  );

  it.effect("names a line that a rule moved to another account with the file's row", () =>
    Effect.gen(function* namesAMovedLine() {
      yield* linked;
      const cash = (yield* call("create_account", { name: "Cash" })).id;
      yield* call("create_rule", {
        conditions: [{ field: "imported_payee", op: "is", value: "Cafe" }],
        actions: [{ op: "set", field: "account", value: cash }],
      });
      yield* filed(["FIT1", 3, -350, "Cafe"]);
      erste.lines = [coffee("E1")];
      const result = present(yield* sync(giro));
      expect(result.message).toContain("1 new line may already be here from a file:");
      expect(yield* rows(cash)).toHaveLength(2);
    }),
  );
});

describe("a file imported after a sync took the purchases", () => {
  beforeEach(setUp);

  let giro: string;

  const synced = Effect.fnUntraced(function* synced(...lines: readonly FakeLine[]) {
    giro = present((yield* connect("Erste Bank", [erste], ["Giro"]))[0]);
    erste.lines = [...lines];
    yield* sync(giro);
  });

  const file = (...purchases: readonly (readonly [string, number, number])[]) => ({
    account: giro,
    fileName: "bank.ofx",
    content: `<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKTRANLIST>${purchases
      .map(
        ([id, back, cents]) =>
          `<STMTTRN><DTPOSTED>${day(back).replaceAll("-", "")}</DTPOSTED><TRNAMT>${(cents / 100).toFixed(2)}</TRNAMT><FITID>${id}</FITID><NAME>Baker</NAME></STMTTRN>`,
      )
      .join("")}</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`,
  });

  const marks = Effect.fnUntraced(function* marks(
    ...purchases: readonly (readonly [string, number, number])[]
  ) {
    const preview = yield* call("preview_import", file(...purchases));
    return new Map(preview.rows.map((row) => [row.importedId, row.mayBeHere]));
  });

  it.effect("marks and names the rows that may be here, and still takes them", () =>
    Effect.gen(function* marksAndNames() {
      yield* synced(coffee("E1", 30), coffee("E2", 30));
      ageSeenLines(20);
      const bought = [
        ["FIT1", 30, -350],
        ["FIT2", 30, -350],
      ] as const;
      expect(yield* marks(...bought)).toEqual(
        new Map([
          ["FIT1", true],
          ["FIT2", true],
        ]),
      );
      const before = yield* rows(giro);
      const result = yield* call("import_transactions", file(...bought));
      expect(result.added).toHaveLength(2);
      expect(result.warning).toBe(
        `2 new rows may already be here from the bank: -3.50 on ${day(30)}; -3.50 on ${day(30)}. Look for a double, and merge the two if it is one`,
      );
      expect(yield* rows(giro)).toHaveLength(before.length + 2);
      yield* call("undo", {});
      expect(yield* rows(giro)).toHaveLength(before.length);
    }),
  );

  it.effect("marks a row of the same amount within 7 days of a line, and no other", () =>
    Effect.gen(function* marksWithinSevenDays() {
      yield* synced(coffee("E1", 30));
      expect(yield* marks(["NEAR", 23, -350], ["FAR", 38, -350], ["OTHER", 30, -351])).toEqual(
        new Map([
          ["NEAR", true],
          ["FAR", false],
          ["OTHER", false],
        ]),
      );
    }),
  );

  it.effect("says nothing of rows that are not new, or beside a file's own rows", () =>
    Effect.gen(function* saysNothing() {
      yield* synced(coffee("E1", 30));
      const untold = yield* call("import_transactions", {
        account: giro,
        rows: [{ date: day(30), amount: -350 }],
      });
      expect(untold).toMatchObject({ added: [], warning: null });
      yield* call("import_transactions", file(["OLD", 60, -900]));
      const again = yield* call("import_transactions", file(["OLD", 60, -900]));
      expect(again.warning).toBeNull();
      expect(yield* marks(["OLD", 60, -900], ["NEXT", 60, -900])).toEqual(
        new Map([
          ["OLD", false],
          ["NEXT", false],
        ]),
      );
    }),
  );

  it.effect("knows the bank's line after it was merged into a file's row", () =>
    Effect.gen(function* knowsAMergedLine() {
      yield* synced(coffee("E1", 30));
      const filed = yield* call("import_transactions", file(["FIT1", 30, -350]));
      const sent = present((yield* rows(giro)).find((row) => row.transactionId !== filed.added[0]));
      yield* call("merge_transactions", {
        keep: present(filed.added[0]),
        drop: sent.transactionId,
      });
      expect(yield* marks(["OTHERFILE", 29, -350])).toEqual(new Map([["OTHERFILE", true]]));
    }),
  );
});

describe("a line beside one from before the fetch's first day", () => {
  beforeEach(setUp);
  const imported = Effect.fnUntraced(function* imported(payee: string) {
    const [giro] = yield* connect("Erste Bank", [erste], ["Giro"]);
    const account = present(giro);
    yield* call("import_transactions", {
      account,
      rows: [{ date: day(20), amount: -2050, payee }],
    });
    yield* linkAgain(account, 19);
    return account;
  });

  it.effect("comes in beside a line that has no id of the bank's own", () =>
    Effect.gen(function* comesInBesideALineThat() {
      const [giro] = yield* connect("Erste Bank", [erste], ["Giro"]);
      const fee = line(null, day(20), -2050, "Fee");
      erste.lines = [fee];
      yield* sync(giro);
      yield* linkAgain(present(giro), 19);
      erste.lines = [fee, line("E1", day(18), -2050, "Fee")];
      expect(yield* sync(giro)).toMatchObject({ status: "ok", added: 1, updated: 0 });
      expect(yield* balance(present(giro))).toBe(-4100);
    }),
  );

  it.effect("is the file's row when the bank books it a day later", () =>
    Effect.gen(function* isTheFileSRowWhen() {
      const giro = yield* imported("Billa");
      erste.lines = [line("E1", day(19), -2050, "Billa", { transaction_date: day(20) })];
      expect(yield* sync(giro)).toMatchObject({ status: "ok", added: 0, updated: 1 });
      expect(yield* rows(giro)).toHaveLength(1);
    }),
  );

  it.effect("is the file's row under another name when one of its days is the same", () =>
    Effect.gen(function* isTheFileSRowUnder() {
      const giro = yield* imported("Billa Dankt");
      erste.lines = [line("E1", day(19), -2050, "Rewe Int", { value_date: day(20) })];
      expect(yield* sync(giro)).toMatchObject({ status: "ok", added: 0, message: null });
    }),
  );

  it.effect("says so for a week when neither the payee nor a day agrees", () =>
    Effect.gen(function* saysSoForAWeekWhen() {
      const giro = yield* imported("Billa");
      erste.lines = [line("E1", day(18), -2050, "Spar")];
      const result = present(yield* sync(giro));
      expect(result).toMatchObject({ status: "attention", added: 0, updated: 1 });
      expect(result.message).toContain(`-20.50 on ${day(18)} for the one on ${day(20)}`);
      expect(yield* sync(giro), "the next fetch still says it").toMatchObject({
        status: "attention",
        message: result.message,
      });
      ageSeenLines(8);
      expect(yield* sync(giro)).toMatchObject({ status: "ok", message: null });
    }),
  );

  it.effect("says so for a reconciled row too, which the match does not change", () =>
    Effect.gen(function* saysSoForAReconciledRow() {
      const giro = yield* imported("Billa");
      yield* call("reconcile_account", { id: giro, balance: -2050 });
      erste.lines = [line("E1", day(18), -2050, "Spar")];
      expect(yield* sync(giro)).toMatchObject({ status: "attention", unchanged: 1 });
      expect(yield* rows(giro)).toHaveLength(1);
    }),
  );

  it.effect("joins a transfer the other account's file brought in", () =>
    Effect.gen(function* joinsATransferTheOtherAccount() {
      const [giro, savings] = yield* connect("Erste Bank", [erste, revolut], ["Giro", "Savings"]);
      yield* call("import_transactions", {
        account: present(giro),
        rows: [{ date: day(20), amount: -50_000, payee: "Own" }],
      });
      const { transactionId } = present((yield* rows(present(giro)))[0]);
      yield* call("update_transaction", {
        id: transactionId,
        account: present(giro),
        transferAccount: present(savings),
      });
      yield* linkAgain(present(savings), 19);
      revolut.lines = [line("S1", day(19), 50_000, "Me")];
      expect(yield* sync(savings)).toMatchObject({ status: "ok", added: 0, updated: 1 });
      expect(yield* balance(present(savings))).toBe(50_000);
    }),
  );
});

describe("a linked account that is closed", () => {
  beforeEach(setUp);

  it.effect("keeps its link and what it has seen, closed and after undo", () =>
    Effect.gen(function* keepsItsLinkAndWhatIt() {
      const [giro] = yield* connect("Erste Bank", [erste], ["Giro"]);
      erste.lines = [line("E1", day(3), -500, "Shop")];
      yield* sync(giro);
      yield* call("delete_transactions", {
        ids: [present((yield* rows(present(giro)))[0]).transactionId],
      });
      yield* call("close_account", { id: present(giro) });
      expect((yield* call("bank_status")).links).toMatchObject([
        { account: giro, providerAccount: "erste-1" },
      ]);
      const begun = yield* call("begin_bank_link", { bank: "Erste Bank", country: "AT" });
      const renewed = yield* call("complete_bank_link", {
        redirectUrl: `${REDIRECT}?code=good-code&state=${new URL(begun.url).searchParams.get("state")}`,
      });
      expect((yield* call("bank_status")).links).toMatchObject([
        { account: giro, providerAccount: "erste-1", connection: renewed.id },
      ]);
      yield* call("undo");
      expect((yield* call("list_accounts")).map((each) => each.id)).toEqual([giro]);
      expect(yield* sync(giro)).toMatchObject({ status: "ok", added: 0, dismissed: 1 });
    }),
  );

  it.live("is fetched only when it is named", () =>
    Effect.gen(function* isFetchedOnlyWhenItIs() {
      const [giro, main] = yield* connect("Erste Bank", [erste, revolut], ["Giro", "Main"]);
      yield* call("update_book", { bankAutoSync: true });
      erste.lines = [line("E1", day(3), -500, "Shop")];
      yield* call("close_account", { id: present(giro) });
      const all = yield* call("sync_bank_accounts");
      expect(all.map((each) => each.account)).toEqual([main]);
      yield* pass((yield* Clock.currentTimeMillis) + 7 * 3_600_000);
      expect(yield* rows(present(giro))).toEqual([]);
      expect(yield* sync(giro)).toMatchObject({ added: 1 });
    }),
  );
});

describe("what a review of the fetch found", () => {
  beforeEach(setUp);
  it.effect("survives a bank repeating one id on two lines that both match", () =>
    Effect.gen(function* survivesABankRepeatingOneId() {
      const [giro] = yield* connect("Erste Bank", [erste], ["Giro"]);
      yield* call("create_transaction", { account: giro, date: day(3), amount: -1000, payee: "A" });
      yield* call("create_transaction", { account: giro, date: day(3), amount: -2000, payee: "B" });
      erste.lines = [line("SAME", day(3), -1000, "A"), line("SAME", day(3), -2000, "B")];
      const result = yield* sync(giro);
      expect(result, "a result for the account, not an error").toMatchObject({ updated: 2 });
      expect(yield* balance(present(giro))).toBe(-3000);
      const again = yield* sync(giro);
      expect(present(again).added, "the repeat does not come in as a third line").toBe(0);
      expect(present(again).conflicts, "each line keeps its own id, so nothing conflicts").toBe(0);
      expect(yield* balance(present(giro))).toBe(-3000);
    }),
  );

  it.effect("reports a save that fails on the link, and lets the next fetch run", () =>
    Effect.gen(function* reportsASaveThatFailsOn() {
      const [giro] = yield* connect("Erste Bank", [erste], ["Giro"]);
      erste.lines = [line("E1", day(3), -500, "Shop")];
      const file = new DatabaseSync(s.path.join(s.home, "books", `${book}.sqlite`));
      file.exec(
        "CREATE TRIGGER boom BEFORE INSERT ON postings BEGIN SELECT RAISE(ABORT, 'disk trouble'); END",
      );
      expect(yield* sync(giro), "the failure lands on the account's result").toMatchObject({
        status: "failed",
        added: 0,
      });
      file.exec("DROP TRIGGER boom");
      file.close();
      expect(yield* sync(giro), "no claim is left behind").toMatchObject({
        status: "ok",
        added: 1,
      });
    }),
  );

  it.effect("starts from a balance only when it counts booked money alone", () =>
    Effect.gen(function* startsFromABalanceOnlyWhen() {
      erste.balances = [{ type: "ITAV", amount: "900.00" }];
      const [giro] = yield* connect("Erste Bank", [erste], ["Giro"]);
      erste.lines = [line("E1", day(3), -500, "Shop")];
      yield* sync(giro);
      expect(
        yield* balance(present(giro)),
        "pending money must not become a starting balance",
      ).toBe(-500);
    }),
  );

  it.effect("starts from what landed, not from what the bank sent", () =>
    Effect.gen(function* startsFromWhatLandedNotFrom() {
      erste.balances = [{ type: "CLBD", amount: "1000.00" }];
      const [giro] = yield* connect("Erste Bank", [erste], ["Giro"]);
      yield* call("create_rule", {
        conditions: [{ field: "imported_payee", op: "contains", value: "Hold" }],
        actions: [{ op: "delete-transaction" }],
      });
      erste.lines = [line("E1", day(3), -2500, "Shop"), line("E2", day(3), -4000, "Card Hold")];
      yield* sync(giro);
      expect(
        yield* balance(present(giro)),
        "the bank's balance, with the deleted line left out",
      ).toBe(100_000);
    }),
  );

  it.effect("refuses to feed a second account from one bank account", () =>
    Effect.gen(function* refusesToFeedASecondAccount() {
      yield* connect("Erste Bank", [erste], ["Giro"]);
      const { connections } = yield* call("bank_status");
      expect(
        (yield* Effect.flip(
          call("link_bank_account", {
            connection: present(connections[0]).id,
            providerAccount: erste.uid,
            name: "Giro again",
          }),
        )).message,
      ).toMatch(/already feeds/u);
      expect((yield* call("list_accounts")).map((each) => each.name)).toEqual(["Giro"]);
    }),
  );

  it.effect("is not silenced by a transaction dated ahead", () =>
    Effect.gen(function* isNotSilencedByATransaction() {
      fake.sessionAccounts = [erste];
      const begun = yield* call("begin_bank_link", { bank: "Erste Bank", country: "AT" });
      const state = new URL(begun.url).searchParams.get("state");
      const connection = yield* call("complete_bank_link", {
        redirectUrl: `${REDIRECT}?code=good-code&state=${state}`,
      });
      const account = (yield* call("create_account", { name: "Giro", balance: 0 })).id;
      yield* call("create_transaction", {
        account,
        date: addDays(today(), 30),
        amount: -100,
        payee: "Next month's bill",
      });

      const link = yield* call("link_bank_account", {
        connection: connection.id,
        providerAccount: erste.uid,
        account,
      });
      expect(link.historyStart <= today()).toBe(true);
      erste.lines = [line("E1", today(), -500, "Shop")];
      expect(yield* sync(account)).toMatchObject({ added: 1 });
    }),
  );

  it.effect("leaves what can be redone when a write changes nothing undoable", () =>
    Effect.gen(function* leavesWhatCanBeRedoneWhen() {
      const [giro] = yield* connect("Erste Bank", [erste], ["Giro"]);
      yield* call("create_transaction", {
        account: giro,
        date: day(1),
        amount: -700,
        payee: "Mine",
      });
      yield* call("undo");
      yield* call("restore_dismissed_imports", { account: giro, importedIds: ["none"] });
      yield* call("unlink_bank_account", { account: giro });
      expect((yield* call("redo")).done).toBe(true);
      expect(yield* balance(present(giro))).toBe(-700);
    }),
  );
});

describe("transfers between two linked accounts", () => {
  beforeEach(setUp);
  it.effect("counts a hand-entered transfer once when each bank's file names its side", () =>
    Effect.gen(function* countsAHandEnteredTransferOnce() {
      const from = (yield* call("create_account", { name: "From", balance: 50_000 })).id;
      const to = (yield* call("create_account", { name: "To", balance: 0 })).id;
      yield* call("create_transaction", {
        account: from,
        date: day(5),
        amount: -20_000,
        transferAccount: to,
      });

      const importLine = (account: string, importedId: string, amount: number) =>
        call("import_transactions", {
          account,
          rows: [{ date: day(5), amount, payee: "Top up", importedId, cleared: true }],
        });
      yield* importLine(from, "file-out", -20_000);
      yield* importLine(to, "file-in", 20_000);
      expect(yield* balance(to), "the old importer gave 400.00 here").toBe(20_000);
      expect(yield* balance(from)).toBe(30_000);
      yield* importLine(to, "file-in", 20_000);
      expect(yield* balance(to), "fetching the same line again changes nothing").toBe(20_000);
    }),
  );

  const pair = Effect.fnUntraced(function* pair() {
    const [giro] = yield* connect("Erste Bank", [erste], ["Giro"]);
    const [main] = yield* connect("Revolut", [revolut], ["Main"]);
    erste.lines = [line("E1", day(3), -10_000, "Revolut Bank")];
    revolut.lines = [line("R1", day(2), 10_000, "Top-up from Erste")];
    return { giro: present(giro), main: present(main) };
  });

  it.effect("takes both banks' lines into a transfer entered by hand", () =>
    Effect.gen(function* takesBothBanksLinesIntoA() {
      const { giro, main } = yield* pair();
      const transfer = yield* call("create_transaction", {
        account: giro,
        date: day(3),
        amount: -10_000,
        transferAccount: main,
      });
      expect(yield* sync(giro)).toMatchObject({ added: 0, updated: 1 });
      expect(yield* sync(main)).toMatchObject({ added: 0, updated: 1 });
      expect(yield* balance(giro)).toBe(-10_000);
      expect(yield* balance(main)).toBe(10_000);
      const tx = yield* call("get_transaction", { id: transfer.id });
      const ids = Object.fromEntries(tx.postings.map((each) => [each.accountId, each.importedId]));
      expect(ids).toEqual({ [giro]: "E1", [main]: "R1" });
      expect(yield* sync(giro)).toMatchObject({ added: 0, updated: 0, unchanged: 1 });
      expect(yield* sync(main)).toMatchObject({ added: 0, updated: 0, unchanged: 1 });
      expect(yield* balance(main)).toBe(10_000);
    }),
  );

  for (const order of ["giro first", "revolut first"] as const) {
    it.effect(`a rule makes one transfer of both lines, ${order}`, () =>
      Effect.gen(function* aRuleMakesOneTransferOf() {
        const { giro, main } = yield* pair();
        yield* call("create_rule", {
          conditions: [{ field: "imported_payee", op: "contains", value: "Revolut" }],
          actions: [{ op: "set", field: "transfer_account", value: main }],
        });
        const sequence = order === "giro first" ? [giro, main] : [main, giro];
        for (const account of sequence) {
          yield* sync(account);
        }
        for (const account of sequence) {
          expect(yield* sync(account)).toMatchObject({ added: 0 });
        }
        expect(yield* balance(giro)).toBe(-10_000);
        expect(yield* balance(main)).toBe(10_000);
        const row = present((yield* rows(giro))[0]);
        expect(row.counterpart).toMatchObject({ kind: "transfer" });
        expect(yield* rows(main)).toHaveLength(1);
        const tx = yield* call("get_transaction", { id: row.transactionId });
        expect(tx.postings.map((each) => present(each.importedId)).toSorted()).toEqual([
          "E1",
          "R1",
        ]);
      }),
    );
  }

  it.effect("make_transfer joins two lines that came in apart, and undo parts them again", () =>
    Effect.gen(function* makeTransferJoinsTwoLinesThat() {
      const { giro, main } = yield* pair();
      yield* sync(giro);
      yield* sync(main);
      expect(yield* balance(main)).toBe(10_000);
      const from = present((yield* rows(giro))[0]);
      const to = present((yield* rows(main))[0]);
      const made = yield* call("make_transfer", { from: from.transactionId, to: to.transactionId });
      expect(made.postings.map((each) => present(each.importedId)).toSorted()).toEqual([
        "E1",
        "R1",
      ]);
      expect(yield* sync(giro)).toMatchObject({ added: 0, unchanged: 1 });
      expect(yield* sync(main)).toMatchObject({ added: 0, unchanged: 1 });
      expect(yield* balance(giro)).toBe(-10_000);
      expect(yield* balance(main)).toBe(10_000);
      yield* call("undo");
      expect(yield* rows(giro)).toHaveLength(1);
      expect(yield* rows(main)).toHaveLength(1);
      const back = present((yield* rows(main))[0]);
      expect(back.transactionId).toBe(to.transactionId);
      expect(yield* sync(main)).toMatchObject({ added: 0 });
    }),
  );

  it.effect("deleting the transfer leaves both lines out", () =>
    Effect.gen(function* deletingTheTransferLeavesBothLines() {
      const { giro, main } = yield* pair();
      yield* sync(giro);
      yield* sync(main);
      const from = present((yield* rows(giro))[0]);
      const to = present((yield* rows(main))[0]);
      const made = yield* call("make_transfer", { from: from.transactionId, to: to.transactionId });
      yield* call("delete_transactions", { ids: [made.id] });
      expect(yield* sync(giro)).toMatchObject({ added: 0, dismissed: 1 });
      expect(yield* sync(main)).toMatchObject({ added: 0, dismissed: 1 });
    }),
  );
});

describe("a line a rule puts in another account", () => {
  const moved = Effect.fnUntraced(function* moved() {
    yield* setUp();
    const [giro] = yield* connect("Erste Bank", [erste], ["Giro"]);
    const { id: card } = yield* call("create_account", { name: "Card" });
    yield* call("create_rule", {
      conditions: [{ field: "imported_payee", op: "contains", value: "Card" }],
      actions: [{ op: "set", field: "account", value: card }],
    });
    erste.lines = [line("E1", day(3), -10_000, "Card payment")];
    return { giro: present(giro), card };
  });

  it.effect("comes in once, and is not listed as left out", () =>
    Effect.gen(function* comesInOnceAndIsNot() {
      const { giro, card } = yield* moved();
      expect(yield* sync(giro)).toMatchObject({ added: 1 });
      expect(yield* sync(giro)).toMatchObject({ added: 0, unchanged: 1, dismissed: 0 });
      expect(yield* balance(card)).toBe(-10_000);
      expect(yield* call("list_dismissed_imports", { account: giro })).toEqual([]);
    }),
  );

  it.effect("stays left out once it is deleted there", () =>
    Effect.gen(function* staysLeftOutOnceItIs() {
      const { giro, card } = yield* moved();
      yield* sync(giro);
      const row = present((yield* rows(card))[0]);
      yield* call("delete_transactions", { ids: [row.transactionId] });
      expect(yield* sync(giro)).toMatchObject({ added: 0, dismissed: 1 });
      expect(yield* call("list_dismissed_imports", { account: giro })).toHaveLength(1);
    }),
  );

  it.effect("is a conflict when the bank sends it with another amount", () =>
    Effect.gen(function* isAConflictWhenTheBank() {
      const { giro, card } = yield* moved();
      yield* sync(giro);
      erste.lines = [line("E1", day(3), -9000, "Card payment")];
      expect(yield* sync(giro)).toMatchObject({ added: 0, conflicts: 1 });
      expect(yield* balance(card)).toBe(-10_000);
    }),
  );

  it.effect("comes in beside a line of the other account's own with the same id", () =>
    Effect.gen(function* comesInBesideALineOf() {
      const { giro, card } = yield* moved();
      yield* call("import_transactions", {
        account: card,
        rows: [{ date: day(20), amount: -500, payee: "Shop", importedId: "E1" }],
      });
      expect(yield* sync(giro)).toMatchObject({ added: 1, conflicts: 0 });
      expect(yield* sync(giro)).toMatchObject({ added: 0, conflicts: 0 });
      expect(yield* balance(card)).toBe(-10_500);
    }),
  );
});

describe("what a bank refuses", () => {
  beforeEach(setUp);
  it.effect("allows 4 fetches a day unless forced", () =>
    Effect.gen(function* allows4FetchesADayUnless() {
      const [giro] = yield* connect("Erste Bank", [erste], ["Giro"]);
      for (let fetch = 0; fetch < 4; fetch += 1) {
        expect(present(yield* sync(giro)).status).toBe("ok");
      }
      const before = fake.requests.length;
      const fifth = yield* sync(giro);
      expect(present(fifth).status).toBe("rate_limited");
      expect(fake.requests.length).toBe(before);
      expect(present(yield* sync(giro, { force: true })).status).toBe("ok");
      expect(present((yield* call("bank_status")).links[0]).fetchesToday).toBe(5);
    }),
  );

  it.live("waits 6 hours after the bank's rate limit, and does not ask for a new consent", () =>
    Effect.gen(function* waits6HoursAfterTheBank() {
      const [giro] = yield* connect("Erste Bank", [erste], ["Giro"]);
      fake.failure = {
        status: 429,
        body: { error: "ASPSP_RATE_LIMIT_EXCEEDED", message: "Slow down" },
      };
      expect(yield* sync(giro)).toMatchObject({ status: "rate_limited", added: 0 });
      fake.failure = null;
      const before = fake.requests.length;
      expect(present(yield* sync(giro)).status).toBe("rate_limited");
      expect(fake.requests.length).toBe(before);
      const { links, connections } = yield* call("bank_status");
      expect(
        Date.parse(present(present(links[0]).retryAfter)) - (yield* Clock.currentTimeMillis),
      ).toBeGreaterThan(5.9 * 3_600_000);
      expect(present(connections[0]).status).toBe("active");
    }),
  );

  it.effect("asks for a new consent when the session ends early", () =>
    Effect.gen(function* asksForANewConsentWhen() {
      const [giro] = yield* connect("Erste Bank", [erste], ["Giro"]);
      fake.failure = {
        status: 401,
        body: { error: "EXPIRED_SESSION", message: "Session expired" },
      };
      expect(yield* sync(giro)).toMatchObject({ status: "reauth_required" });
      expect(present((yield* call("bank_status")).connections[0]).status).toBe("expired");
      fake.failure = null;
      const before = fake.requests.length;
      expect(present(yield* sync(giro)).status).toBe("reauth_required");
      expect(fake.requests.length).toBe(before);
    }),
  );

  it.live("asks for a new consent once its end has passed, without a fetch", () =>
    Effect.gen(function* asksForANewConsentOnce() {
      fake.validUntil = DateTime.formatIso(DateTime.subtract(yield* DateTime.now, { seconds: 1 }));
      const [giro] = yield* connect("Erste Bank", [erste], ["Giro"]);
      expect(present((yield* call("bank_status")).connections[0]).status).toBe("expired");
      const before = fake.requests.length;
      expect(present(yield* sync(giro)).status).toBe("reauth_required");
      expect(fake.requests.length).toBe(before);
    }),
  );

  it.effect("reports an account's failure in its result and goes on to the next", () =>
    Effect.gen(function* reportsAnAccountSFailureIn() {
      const [giro, main] = yield* connect("Erste Bank", [erste, revolut], ["Giro", "Main"]);
      fake.accounts.delete("erste-1");
      revolut.lines = [line("R1", day(2), 100, "Someone")];
      const results = yield* call("sync_bank_accounts");
      expect(results.find((each) => each.account === giro)).toMatchObject({ status: "failed" });
      expect(results.find((each) => each.account === main)).toMatchObject({
        status: "ok",
        added: 1,
      });
    }),
  );

  it.effect("lets no response body or token into what a failure says", () =>
    Effect.gen(function* letsNoResponseBodyOrToken() {
      const [giro] = yield* connect("Erste Bank", [erste], ["Giro"]);
      fake.failure = { status: 500, body: { detail: "Bearer abc.def.ghi", key: TEST_KEY } };
      const result = yield* sync(giro);
      expect(present(result).status).toBe("failed");
      expect(JSON.stringify(result)).not.toContain("Bearer");
      expect(JSON.stringify(yield* call("bank_status"))).not.toContain("Bearer");
    }),
  );

  it.effect("a key that went missing is a status, not a crash", () =>
    Effect.gen(function* aKeyThatWentMissingIs() {
      const [giro] = yield* connect("Erste Bank", [erste], ["Giro"]);
      yield* s.call("remove_bank_credentials");
      expect(yield* sync(giro)).toMatchObject({ status: "failed" });
    }),
  );
});

const pass = (at: number) =>
  syncDueBankAccounts(at).pipe(Effect.provide(Books.layer({ home: s.home })));

const fetches = () => fake.requests.filter((each) => each.path.includes("/transactions")).length;

describe("fetching by itself", () => {
  beforeEach(setUp);
  it.live("rests after a failure, so an outage does not use up the day's fetches", () =>
    Effect.gen(function* restsAfterAFailureSoAn() {
      const [giro] = yield* connect("Erste Bank", [erste], ["Giro"]);
      yield* call("update_book", { bankAutoSync: true });
      fake.failure = { status: 500, body: { error: "OUTAGE", message: "Down" } };
      const start = yield* Clock.currentTimeMillis;
      yield* pass(start);
      const after = fetches();
      expect(
        after,
        "One pass over this home, as the server's timer runs it, at a given time.",
      ).toBe(1);
      yield* pass(start + 15 * 60_000);
      yield* pass(start + 60 * 60_000);
      expect(fetches(), "no retry within 6 hours").toBe(after);
      fake.failure = null;
      expect(yield* sync(giro), "a person can still fetch").toMatchObject({ status: "ok" });
    }),
  );

  it.live("does nothing unless the book asks for it", () =>
    Effect.gen(function* doesNothingUnlessTheBookAsks() {
      const [giro] = yield* connect("Erste Bank", [erste], ["Giro"]);
      erste.lines = [line("E1", day(3), -500, "Shop")];
      yield* pass(yield* Clock.currentTimeMillis);
      expect(fetches()).toBe(0);
      expect(yield* rows(present(giro))).toHaveLength(0);
    }),
  );

  it.live("fetches what is due, then waits 6 hours", () =>
    Effect.gen(function* fetchesWhatIsDueThenWaits() {
      const [giro] = yield* connect("Erste Bank", [erste], ["Giro"]);
      yield* call("update_book", { bankAutoSync: true });
      erste.lines = [line("E1", day(3), -500, "Shop")];
      yield* pass(yield* Clock.currentTimeMillis);
      expect(fetches()).toBe(1);
      expect(yield* rows(present(giro))).toHaveLength(1);
      yield* pass((yield* Clock.currentTimeMillis) + 5 * 3_600_000);
      expect(fetches()).toBe(1);
      yield* pass((yield* Clock.currentTimeMillis) + 6 * 3_600_000);
      expect(fetches()).toBe(2);
    }),
  );

  it.live("leaves an ended consent alone", () =>
    Effect.gen(function* leavesAnEndedConsentAlone() {
      yield* connect("Erste Bank", [erste], ["Giro"]);
      yield* call("update_book", { bankAutoSync: true });
      fake.failure = { status: 401, body: { error: "EXPIRED_SESSION", message: "Ended" } };
      yield* pass(yield* Clock.currentTimeMillis);
      const before = fetches();
      yield* pass((yield* Clock.currentTimeMillis) + 7 * 3_600_000);
      expect(fetches()).toBe(before);
    }),
  );
});

const KeptLine = Schema.StructWithRest(Schema.Struct({ line: Schema.Json }), [
  Schema.Record(Schema.String, Schema.Json),
]);

const decodeSeenImports = Schema.decodeUnknownSync(
  Schema.Array(
    Schema.Struct({
      imported_id: Schema.String,
      line: Schema.NullOr(Schema.fromJsonString(KeptLine)),
    }),
  ),
);

const decodeJson = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Json));

const keptLines = (account: string, id: string = book) => {
  const file = new DatabaseSync(s.path.join(s.home, "books", `${id}.sqlite`));
  try {
    const found = decodeSeenImports(
      file.prepare("SELECT imported_id, line FROM seen_imports WHERE account_id = ?").all(account),
    );
    return Object.fromEntries(found.map((row) => [row.imported_id, row.line]));
  } finally {
    file.close();
  }
};

const decodeLeftOut = Schema.decodeUnknownSync(
  Schema.Array(
    Schema.Struct({ line: Schema.fromJsonString(Schema.Struct({ line: Schema.Json })) }),
  ),
);

const leftOutLines = (account: string) => {
  const file = new DatabaseSync(s.path.join(s.home, "books", `${book}.sqlite`));
  try {
    return decodeLeftOut(
      file
        .prepare("SELECT line FROM left_out_lines WHERE account_id = ? ORDER BY rowid")
        .all(account),
    ).map((row) => row.line.line);
  } finally {
    file.close();
  }
};

const forgetLines = () => {
  const file = new DatabaseSync(s.path.join(s.home, "books", `${book}.sqlite`));
  file.exec("UPDATE seen_imports SET line = NULL");
  file.close();
};

const asSent = (sent: FakeLine | undefined) => decodeJson(JSON.stringify(present(sent)));

describe("the line the bank sent", () => {
  beforeEach(setUp);
  const sent = line("E1", day(3), -1150, "Tabak Trafik", {
    value_date: day(4),
    creditor_account: { iban: "AT483200000012345864" },
    debtor_account: { iban: "AT001" },
    merchant_category_code: "5993",
    bank_transaction_code: { code: "CCRD", sub_code: "POSD" },
    a_field_no_one_knows: { nested: [1, "two", null] },
    remittance_information: ["TABAK TRAFIK 2362  K2   03.11. 09:45"],
  });

  it.effect("keeps every field as it arrived, IBANs and fields reeve does not read included", () =>
    Effect.gen(function* keepsEveryFieldAsItArrived() {
      const [giro] = yield* connect("Erste Bank", [erste], ["Giro"]);
      erste.lines = [sent];
      yield* sync(giro);
      expect(keptLines(present(giro))).toEqual({
        E1: {
          source: "bank",
          bank: { name: "Erste Bank", country: "AT" },
          currency: "EUR",
          line: asSent(sent),
          added: true,
        },
      });
      const row = present((yield* rows(present(giro)))[0]);
      const tx = yield* call("get_transaction", { id: row.transactionId });
      expect(JSON.stringify(tx), "the transaction carries none of it").not.toContain("AT4832");
      expect(JSON.stringify(yield* rows(present(giro)))).not.toContain("AT4832");
    }),
  );

  it.effect("writes a line once: a later fetch, or a conflict, leaves the first", () =>
    Effect.gen(function* writesALineOnceALater() {
      const [giro] = yield* connect("Erste Bank", [erste], ["Giro"]);
      erste.lines = [sent];
      yield* sync(giro);
      erste.lines = [{ ...sent, remittance_information: ["CHANGED BY THE BANK"] }];
      yield* sync(giro);
      erste.lines = [line("E1", day(3), -9999, "Tabak Trafik")];
      expect(yield* sync(giro)).toMatchObject({ conflicts: 1 });
      expect(keptLines(present(giro)).E1?.line).toEqual(asSent(sent));
    }),
  );

  it.effect("fills a line taken before lines were kept, held or deleted, on the next fetch", () =>
    Effect.gen(function* fillsALineTakenBeforeLines() {
      const [giro] = yield* connect("Erste Bank", [erste], ["Giro"]);
      erste.lines = [sent, line("E2", day(2), -500, "Shop")];
      yield* sync(giro);
      const shop = present((yield* rows(present(giro))).find((row) => row.amount === -500));
      yield* call("delete_transactions", { ids: [shop.transactionId] });
      forgetLines();
      expect(yield* sync(giro), "a fetch that adds nothing").toMatchObject({
        added: 0,
        unchanged: 1,
        dismissed: 1,
      });
      const kept = keptLines(present(giro));
      expect(kept.E1?.line).toEqual(asSent(sent));
      expect(kept.E2?.line).toEqual(asSent(erste.lines[1]));
    }),
  );

  it.effect("keeps the line through undo of the fetch, and redo finds the same one", () =>
    Effect.gen(function* keepsTheLineThroughUndoOf() {
      const [giro] = yield* connect("Erste Bank", [erste], ["Giro"]);
      erste.lines = [sent];
      yield* sync(giro);
      yield* call("undo");
      expect(yield* rows(present(giro))).toHaveLength(0);
      expect(keptLines(present(giro)).E1?.line).toEqual(asSent(sent));
      yield* call("redo");
      expect(keptLines(present(giro)).E1?.line).toEqual(asSent(sent));
    }),
  );

  it.effect("follows the bank's id into a merge with a transaction entered by hand", () =>
    Effect.gen(function* followsTheBankSIdInto() {
      const [giro] = yield* connect("Erste Bank", [erste], ["Giro"]);
      erste.lines = [sent];
      yield* sync(giro);
      const fetched = present((yield* rows(present(giro)))[0]);
      const mine = yield* call("create_transaction", {
        account: giro,
        date: day(9),
        amount: -1150,
        payee: "Mine",
      });

      const merged = yield* call("merge_transactions", {
        keep: mine.id,
        drop: fetched.transactionId,
      });
      expect(present(merged.postings.find((each) => each.accountId === giro)).importedId).toBe(
        "E1",
      );
      expect(yield* call("list_dismissed_imports", { account: giro })).toEqual([]);
      expect(keptLines(present(giro)).E1?.line).toEqual(asSent(sent));
    }),
  );

  it.effect("keeps each bank's line on its own side of a transfer", () =>
    Effect.gen(function* keepsEachBankSLineOn() {
      const [giro] = yield* connect("Erste Bank", [erste], ["Giro"]);
      const [main] = yield* connect("Revolut", [revolut], ["Main"]);
      erste.lines = [
        line("E1", day(3), -10_000, "Revolut Bank", { creditor_account: { iban: "LT1" } }),
      ];
      revolut.lines = [
        line("R1", day(2), 10_000, "Top-up from Erste", { debtor_account: { iban: "AT001" } }),
      ];
      yield* call("create_rule", {
        conditions: [{ field: "imported_payee", op: "contains", value: "Revolut" }],
        actions: [{ op: "set", field: "transfer_account", value: main }],
      });
      yield* sync(giro);
      yield* sync(main);
      const row = present((yield* rows(present(giro)))[0]);
      expect(row.counterpart).toMatchObject({ kind: "transfer" });
      expect(keptLines(present(giro)).E1).toMatchObject({
        bank: { name: "Erste Bank" },
        line: asSent(erste.lines[0]),
      });
      expect(keptLines(present(main)).R1).toMatchObject({
        bank: { name: "Revolut" },
        line: asSent(revolut.lines[0]),
      });
    }),
  );

  it.effect("brings a deleted line back from what was kept, and undo leaves it out again", () =>
    Effect.gen(function* bringsADeletedLineBackFrom() {
      const [giro] = yield* connect("Erste Bank", [erste], ["Giro"]);
      erste.lines = [sent];
      yield* sync(giro);
      const first = present((yield* rows(present(giro)))[0]);
      yield* call("delete_transactions", { ids: [first.transactionId] });
      erste.lines = [];
      yield* call("restore_dismissed_imports", { account: giro, importedIds: ["E1"] });
      const back = present((yield* rows(present(giro)))[0]);
      expect(back).toMatchObject({ amount: -1150, date: day(3), payee: "Tabak Trafik" });
      expect(keptLines(present(giro)).E1?.line).toEqual(asSent(sent));
      expect(yield* call("list_dismissed_imports", { account: giro })).toEqual([]);
      yield* call("undo");
      expect(yield* rows(present(giro))).toHaveLength(0);
      expect(yield* call("list_dismissed_imports", { account: giro })).toHaveLength(1);
      expect(keptLines(present(giro)).E1?.line).toEqual(asSent(sent));
    }),
  );

  it.effect("lets a deleted line kept without its text back for the next fetch", () =>
    Effect.gen(function* letsADeletedLineKeptWithout() {
      const [giro] = yield* connect("Erste Bank", [erste], ["Giro"]);
      erste.lines = [sent];
      yield* sync(giro);
      const first = present((yield* rows(present(giro)))[0]);
      yield* call("delete_transactions", { ids: [first.transactionId] });
      forgetLines();
      expect(
        yield* call("restore_dismissed_imports", { account: giro, importedIds: ["E1"] }),
      ).toEqual({ restored: 1 });
      expect(yield* rows(present(giro))).toHaveLength(0);
      expect(yield* sync(giro)).toMatchObject({ added: 1 });
      expect(keptLines(present(giro)).E1?.line).toEqual(asSent(sent));
    }),
  );

  it.effect("puts no bank text in what it says about a line it cannot read", () =>
    Effect.gen(function* putsNoBankTextInWhat() {
      const [giro] = yield* connect("Erste Bank", [erste], ["Giro"]);
      erste.lines = [
        sent,
        {
          ...line("E2", day(2), -500, "SECRET SHOP"),
          // @ts-expect-error -- A bank can send a line that breaks its own contract.
          transaction_amount: "not an amount",
        },
      ];
      const result = yield* sync(giro);
      expect(result).toMatchObject({ status: "attention", added: 1, conflicts: 1 });
      for (const text of ["SECRET", "TABAK", "AT4832", "not an amount"]) {
        expect(JSON.stringify(result)).not.toContain(text);
      }
      expect(JSON.stringify(yield* call("bank_status"))).not.toContain("SECRET");
    }),
  );
});

describe("backups", () => {
  beforeEach(setUp);
  it.effect("a restored book keeps what it has seen and no bank link", () =>
    Effect.gen(function* aRestoredBookKeepsWhatIt() {
      const [giro] = yield* connect("Erste Bank", [erste], ["Giro"]);
      erste.lines = [line("E1", day(3), -500, "Shop")];
      yield* sync(giro);
      const folder = yield* s.files.makeTempDirectoryScoped({ prefix: "reeve-backup-" });
      const path = s.path.join(folder, "backup.sqlite");
      yield* call("export_book", { path });
      const restored = yield* s.call("restore_book", { path, name: "Copy" });
      const { id } = restored;
      expect(yield* s.call("bank_status", { book: id })).toMatchObject({
        connections: [],
        links: [],
      });
      const page = yield* s.call("list_transactions", { book: id, account: giro });
      const tx = yield* s.call("get_transaction", {
        book: id,
        id: present(page.rows[0]).transactionId,
      });
      expect(present(tx.postings.find((each) => each.accountId === giro)).importedId).toBe("E1");
      expect(keptLines(present(giro), id).E1?.line).toEqual(asSent(erste.lines[0]));
    }),
  );
});

const rent = (id: string, back: number) =>
  line(id, day(back), -90_000, "Hausverwaltung", {
    creditor_account: { iban: "AT61 1904 3002 3457 3201" },
    debtor_account: { iban: "AT001" },
  });

describe("rules on the counterparty's account", () => {
  beforeEach(setUp);
  const landlordRule = Effect.fnUntraced(function* landlordRule(actions: readonly RuleAction[]) {
    return yield* call("create_rule", {
      conditions: [{ field: "counterparty_account", op: "is", value: "at61 1904 3002 3457 3201" }],
      actions,
    });
  });

  it.effect("sets the payee and category of a fetched line from the account it went to", () =>
    Effect.gen(function* setsThePayeeAndCategoryOf() {
      const [giro] = yield* connect("Erste Bank", [erste], ["Giro"]);
      const group = yield* call("create_category_group", { name: "Living" });
      const housing = (yield* call("create_category", { name: "Rent", groupId: group.id })).id;
      const landlord = (yield* call("create_payee", { name: "Landlord" })).id;
      yield* landlordRule([
        { op: "set", field: "payee", value: landlord },
        { op: "set", field: "category", value: housing },
      ]);
      erste.lines = [
        rent("E1", 5),
        line("E2", day(4), 2500, "Refund", {
          creditor_account: { iban: "AT611904300234573201" },
          debtor_account: { iban: "AT999" },
        }),
        line("E3", day(3), -1150, "Card", {
          creditor_account: { other: { identification: "2099 0000 0000 0000" } },
        }),
      ];
      yield* sync(giro);
      const byAmount = new Map((yield* rows(present(giro))).map((row) => [row.amount, row]));
      expect(byAmount.get(-90_000), "money out reads the creditor's account").toMatchObject({
        payee: "Landlord",
        counterpart: { kind: "category", id: housing },
      });
      expect(byAmount.get(2500)?.payee, "money in reads the debtor's account").toBe("Refund");
      const card = yield* call("preview_rule", {
        conditions: [{ field: "counterparty_account", op: "is", value: "2099000000000000" }],
      });
      expect(card.total, "a BBAN in other.identification is the account").toBe(1);
    }),
  );

  it.effect("applies to lines already fetched, through apply_rules and preview_rule", () =>
    Effect.gen(function* appliesToLinesAlreadyFetchedThrough() {
      const [giro] = yield* connect("Erste Bank", [erste], ["Giro"]);
      erste.lines = [rent("E1", 5), rent("E2", 35)];
      yield* sync(giro);
      yield* call("create_transaction", {
        account: giro,
        date: day(2),
        amount: -90_000,
        payee: "Hausverwaltung",
      });
      const landlord = (yield* call("create_payee", { name: "Landlord" })).id;
      const rule = yield* landlordRule([{ op: "set", field: "payee", value: landlord }]);
      expect((yield* call("preview_rule", { rule: rule.id })).total).toBe(2);
      const applied = yield* call("apply_rules", { rule: rule.id });
      expect(applied.updated).toHaveLength(2);
      const listed = yield* rows(present(giro));
      expect(listed.filter((row) => row.payee === "Landlord")).toHaveLength(2);
      expect(
        listed.filter((row) => row.payee === "Hausverwaltung"),
        "the one entered by hand has no bank line",
      ).toHaveLength(1);
      yield* call("update_rule", {
        id: rule.id,
        actions: [{ op: "set", field: "notes", value: "rent" }],
      });
      yield* call("apply_rules", { ids: listed.map((row) => row.transactionId) });
      const notes = yield* Effect.forEach(
        listed,
        Effect.fnUntraced(function* notes(row) {
          return (yield* call("get_transaction", { id: row.transactionId })).notes;
        }),
        { concurrency: "unbounded" },
      );

      expect(
        notes.filter((each) => each === "rent"),
        "every rule, by ids",
      ).toHaveLength(2);
    }),
  );

  it.effect("never matches a transaction without a bank line, even with a negative operator", () =>
    Effect.gen(function* neverMatchesATransactionWithoutA() {
      const [giro] = yield* connect("Erste Bank", [erste], ["Giro"]);
      erste.lines = [rent("E1", 5)];
      yield* sync(giro);
      yield* call("create_transaction", {
        account: giro,
        date: day(2),
        amount: -500,
        payee: "Cash",
      });

      for (const op of ["isNot", "doesNotContain", "notOneOf"] as const) {
        const value = op === "notOneOf" ? ["AT000"] : "AT000";
        const preview = yield* call("preview_rule", {
          conditions: [{ field: "counterparty_account", op, value }],
        });
        expect(
          preview.rows.map((row) => row.payee),
          `${op} leaves out Cash`,
        ).toEqual(["Hausverwaltung"]);
      }
    }),
  );

  it.effect("makes a line to one of the person's own accounts a transfer", () =>
    Effect.gen(function* makesALineToOneOf() {
      const [giro] = yield* connect("Erste Bank", [erste], ["Giro"]);
      const [main] = yield* connect("Revolut", [revolut], ["Main"]);
      yield* call("create_rule", {
        conditions: [{ field: "counterparty_account", op: "is", value: "LT12 3456" }],
        actions: [{ op: "set", field: "transfer_account", value: main }],
      });
      erste.lines = [
        line("E1", day(3), -10_000, "Top-up", { creditor_account: { iban: "LT123456" } }),
      ];
      yield* sync(giro);
      const row = present((yield* rows(present(giro)))[0]);
      expect(row.counterpart).toMatchObject({ kind: "transfer", id: main });
      const ruled = yield* call("run_rules", {
        account: giro,
        date: day(1),
        amount: -500,
        counterpartyAccount: "lt12 3456",
      });
      expect(present(ruled).transferAccount, "run_rules takes the account number").toBe(main);
      const unknown = yield* call("run_rules", { account: giro, date: day(1), amount: -500 });
      expect(present(unknown).transferAccount, "and without one, no rule on it holds").toBeNull();
    }),
  );
});

const creditorAt = (iban: string) => ({ creditor_account: { iban } });

describe("rules on a payee's name", () => {
  beforeEach(setUp);

  it.effect("act on new lines, and leave the lines of earlier fetches as they are", () =>
    Effect.gen(function* actOnNewLinesOnly() {
      const [giro] = yield* connect("Erste Bank", [erste], ["Giro"]);
      const other = (yield* call("create_account", { name: "Savings" })).id;
      const group = yield* call("create_category_group", { name: "Living" });
      const food = (yield* call("create_category", { name: "Food", groupId: group.id })).id;
      erste.lines = [
        line("E1", day(3), -500, "Corner Grocer"),
        line("E2", day(3), -600, "To savings"),
      ];
      yield* sync(giro);
      const before = yield* rows(giro);
      yield* call("create_rule", {
        conditions: [{ field: "payee", op: "contains", value: "grocer" }],
        actions: [
          { op: "set", field: "category", value: food },
          { op: "set", field: "notes", value: "HIT" },
        ],
        recategorize: false,
      });
      yield* call("create_rule", {
        conditions: [{ field: "payee", op: "contains", value: "savings" }],
        actions: [{ op: "set", field: "transfer_account", value: other }],
      });
      expect(yield* sync(giro)).toMatchObject({ added: 0, updated: 0, unchanged: 2 });
      expect(yield* rows(giro)).toEqual(before);

      erste.lines.push(line("E3", day(1), -700, "Corner Grocer"));
      expect(yield* sync(giro)).toMatchObject({ added: 1, updated: 0 });
      const added = present((yield* rows(giro)).find((row) => row.amount === -700));
      expect(added).toMatchObject({ notes: "HIT", counterpart: { id: food } });
    }),
  );
});

describe("rules suggested from account numbers", () => {
  beforeEach(setUp);
  const suggestions = Effect.fnUntraced(function* suggestions() {
    return (yield* call("suggest_account_rules")).suggestions;
  });
  it.effect("offers a payee rule for an account whose lines all land on one payee", () =>
    Effect.gen(function* offersAPayeeRuleForAn() {
      const [giro] = yield* connect("Erste Bank", [erste], ["Giro"]);
      erste.lines = [
        line("E1", day(40), -90_000, "Hausverwaltung", creditorAt("AT61 1904")),
        line("E2", day(10), -90_000, "Hausverwaltung", creditorAt("AT611904")),
        line("C1", day(9), -1150, "Tabak Trafik", {
          creditor_account: { other: { identification: "2099000000000000" } },
        }),
        line("C2", day(8), -2000, "Billa", {
          creditor_account: { other: { identification: "2099000000000000" } },
        }),
        line("K1", day(7), -3000, "Klarna Zalando", creditorAt("DE00KLARNA")),
        line("K2", day(6), -4000, "Klarna Ikea", creditorAt("DE00KLARNA")),
        line("O1", day(5), -500, "Once", creditorAt("AT00ONCE")),
      ];
      yield* sync(giro);
      const [only, ...rest] = yield* suggestions();
      expect(rest, "card clearing, a processor and a single line are left out").toEqual([]);
      expect(only).toMatchObject({
        kind: "payee",
        accountNumber: "AT611904",
        lines: 2,
        payee: { name: "Hausverwaltung" },
      });
      const accepted = yield* call("accept_account_suggestion", { accountNumber: "at61 1904" });
      expect(accepted.rule).toMatchObject({
        stage: "pre",
        conditions: [{ field: "counterparty_account", op: "is", value: "AT611904" }],
      });
      expect(yield* suggestions(), "a rule now covers it").toEqual([]);
      erste.lines.push(line("E3", day(1), -90_000, "HV Immobilien GmbH", creditorAt("AT611904")));
      yield* sync(giro, { force: true });
      const latest = present(
        (yield* rows(present(giro))).find((row) => row.amount === -90_000 && row.date === day(1)),
      );
      expect(latest.payee, "a reworded line lands on the payee").toBe("Hausverwaltung");
      yield* s.fails("accept_account_suggestion", { accountNumber: "AT611904" });
    }),
  );

  it.effect(
    "offers to make lines to the person's own account transfers, joining both banks' copies",
    () =>
      Effect.gen(function* offersToMakeLinesToThe() {
        const ownRevolut: FakeAccount = { ...revolut, iban: "LT12 3456", lines: [] };
        const [giro] = yield* connect("Erste Bank", [erste], ["Giro"]);
        const [main] = yield* connect("Revolut", [ownRevolut], ["Main"]);
        erste.lines = [line("E1", day(3), -10_000, "Revolut", creditorAt("LT123456"))];
        ownRevolut.lines = [
          line("R1", day(2), 10_000, "Top-up", { debtor_account: { iban: "AT001" } }),
        ];
        yield* sync(giro);
        yield* sync(main);
        expect(yield* suggestions()).toEqual([
          {
            kind: "transfer",
            accountNumber: "AT001",
            lines: 1,
            account: { id: giro, name: "Giro" },
          },
          {
            kind: "transfer",
            accountNumber: "LT123456",
            lines: 1,
            account: { id: main, name: "Main" },
          },
        ]);
        const accepted = yield* call("accept_account_suggestion", { accountNumber: "LT123456" });
        expect(accepted.transfers).toHaveLength(1);
        const row = present((yield* rows(present(giro)))[0]);
        expect(row.counterpart).toMatchObject({ kind: "transfer", id: main });
        expect(yield* rows(present(main)), "the Revolut copy joined the transfer").toHaveLength(1);
        expect(yield* balance(present(main))).toBe(10_000);
        expect(yield* suggestions(), "the other side is a transfer now too").toEqual([]);
        yield* call("undo");
        expect(yield* rows(present(main)), "one undo step").toHaveLength(1);
        expect(present((yield* rows(present(giro)))[0]).counterpart.kind).not.toBe("transfer");
      }),
  );

  it.effect("dismissing an account number keeps it from coming back", () =>
    Effect.gen(function* dismissingAnAccountNumberKeepsIt() {
      const [giro] = yield* connect("Erste Bank", [erste], ["Giro"]);
      erste.lines = [
        line("E1", day(40), -90_000, "Hausverwaltung", creditorAt("AT611904")),
        line("E2", day(10), -90_000, "Hausverwaltung", creditorAt("AT611904")),
      ];
      yield* sync(giro);
      expect(yield* suggestions()).toHaveLength(1);
      yield* call("dismiss_account_suggestion", { accountNumber: "AT61 1904" });
      yield* call("dismiss_account_suggestion", { accountNumber: "AT611904" });
      expect(yield* suggestions()).toEqual([]);
    }),
  );
});

describe("a sync while large imports run", () => {
  it.effect("waits its turn, adds each line once and leaves the book whole", () =>
    Effect.gen(function* waitsItsTurn() {
      yield* setUp();
      const [giro] = yield* connect("Erste Bank", [erste], ["Giro"]);
      yield* sync(giro);
      const lines = (from: number) =>
        Array.from({ length: 300 }, (_, index) => ({
          date: day(20),
          amount: -100 - from - index,
          payee: `Payee ${index % 7}`,
        }));
      const cash = (yield* call("create_account", { name: "Cash", type: "asset" })).id;
      erste.lines = [line("a", day(3), -4200, "Spar"), line("b", day(2), -999, "Billa")];
      const before = (yield* call("list_transactions", { account: giro })).rows.length;
      const importing = (from: number) =>
        Effect.forkChild(call("import_transactions", { account: cash, rows: lines(from) }));
      const first = yield* importing(0);
      const synced = yield* Effect.forkChild(sync(giro, { force: true }));
      const second = yield* importing(5000);
      expect((yield* Fiber.join(first)).added).toHaveLength(300);
      expect(yield* Fiber.join(synced)).toMatchObject({ status: "ok", added: 2 });
      expect((yield* Fiber.join(second)).added).toHaveLength(300);
      expect((yield* call("list_transactions", { account: giro })).rows).toHaveLength(before + 2);
      expect(yield* s.call("check_book", { id: book })).toMatchObject({ ok: true });
    }),
  );
});

const links = () => Effect.map(call("bank_status"), (status) => status.links);

describe("deleting a linked account", () => {
  beforeEach(setUp);

  const emptied = Effect.fnUntraced(function* emptied() {
    const [giro] = yield* connect("Erste Bank", [erste], ["Giro"]);
    erste.lines = [line("E1", day(3), -500, "Shop")];
    yield* sync(giro);
    const ids = (yield* rows(present(giro))).map(({ transactionId }) => transactionId);
    yield* call("delete_transactions", { ids });
    return present(giro);
  });

  it.effect("keeps a sync and a renewed consent from bringing it back", () =>
    Effect.gen(function* staysDeleted() {
      const giro = yield* emptied();
      yield* call("delete_account", { id: giro });
      expect(yield* links()).toEqual([]);
      yield* call("sync_bank_accounts", {});
      yield* call("begin_bank_link", { bank: "Erste Bank", country: "AT" });
      yield* call("complete_bank_link", { redirectUrl: "good-code" });
      yield* call("sync_bank_accounts", {});
      expect(yield* call("list_accounts", { closed: true })).toEqual([]);
      expect(yield* links()).toEqual([]);
    }),
  );

  it.effect("gives back the link and the memory of seen lines on undo", () =>
    Effect.gen(function* undoesWithTheLink() {
      const giro = yield* emptied();
      const before = yield* links();
      yield* call("delete_account", { id: giro });
      yield* call("undo");
      expect(yield* links()).toEqual(before);
      expect(yield* call("list_dismissed_imports", { account: giro })).toHaveLength(1);
      expect(yield* sync(giro)).toMatchObject({ added: 0, dismissed: 1 });
      yield* call("redo");
      expect(yield* links()).toEqual([]);
      yield* call("undo");
      expect(yield* call("list_dismissed_imports", { account: giro })).toHaveLength(1);
      expect(yield* links()).toHaveLength(1);
    }),
  );

  it.effect("leaves the link away on undo when its consent has ended since", () =>
    Effect.gen(function* consentEnded() {
      const giro = yield* emptied();
      const { connections } = yield* call("bank_status");
      yield* call("delete_account", { id: giro });
      yield* call("remove_bank_connection", { id: present(connections[0]).id });
      yield* call("undo");
      expect((yield* call("list_accounts")).map(({ id }) => id)).toEqual([giro]);
      expect(yield* links()).toEqual([]);
    }),
  );

  it.effect("leaves the link away on undo when the bank account feeds another since", () =>
    Effect.gen(function* relinked() {
      const giro = yield* emptied();
      const { connections } = yield* call("bank_status");
      const other = (yield* call("create_account", { name: "Again" })).id;
      yield* call("delete_account", { id: giro });
      yield* call("link_bank_account", {
        connection: present(connections[0]).id,
        providerAccount: erste.uid,
        account: other,
      });
      yield* call("undo");
      expect(yield* call("list_accounts")).toHaveLength(2);
      expect((yield* links()).map(({ account }) => account)).toEqual([other]);
    }),
  );

  it.effect("leaves the link away on undo when its bank account was linked anew", () =>
    Effect.gen(function* linkedUnderANewId() {
      const [giro] = yield* connect("Erste Bank", [erste, revolut], ["Giro", "Savings"]);
      const other = (yield* call("create_account", { name: "Other" })).id;
      yield* call("delete_account", { id: present(giro) });
      fake.sessionAccounts = [{ ...erste, uid: "erste-2" }];
      yield* call("begin_bank_link", { bank: "Erste Bank", country: "AT" });
      yield* call("complete_bank_link", { redirectUrl: "good-code" });
      const renewed = (yield* call("bank_status")).connections.find(({ accounts }) =>
        accounts.some(({ id }) => id === "erste-2"),
      );
      yield* call("link_bank_account", {
        connection: present(renewed).id,
        providerAccount: "erste-2",
        account: other,
      });
      yield* call("undo");
      expect(yield* call("list_accounts")).toHaveLength(3);
      expect((yield* links()).map(({ accountName }) => accountName).toSorted()).toEqual([
        "Other",
        "Savings",
      ]);
    }),
  );

  it.effect("brings the account back unlinked after a renewed consent, ready to link", () =>
    Effect.gen(function* renewedSince() {
      const giro = yield* emptied();
      yield* call("delete_account", { id: giro });
      yield* call("begin_bank_link", { bank: "Erste Bank", country: "AT" });
      const renewed = yield* call("complete_bank_link", { redirectUrl: "good-code" });
      yield* call("undo");
      expect((yield* call("list_accounts")).map(({ id }) => id)).toEqual([giro]);
      expect(yield* links()).toEqual([]);
      yield* call("link_bank_account", {
        connection: renewed.id,
        providerAccount: erste.uid,
        account: giro,
        historyStart: day(60),
      });
      expect(yield* sync(giro)).toMatchObject({ added: 0, dismissed: 1 });
    }),
  );

  const leftOutOnly = Effect.fnUntraced(function* leftOutOnly() {
    erste.balances = [];
    const [giro] = yield* connect("Erste Bank", [erste], ["Giro"]);
    fake.oddLines = Array.from({ length: 60 }, (_, index) => index);
    yield* sync(giro);
    fake.oddLines = Array.from({ length: 60 }, (_, index) => 60 + index);
    yield* sync(giro);
    return present(giro);
  });

  it.effect("keeps the order of the lines left out, so the oldest is still dropped first", () =>
    Effect.gen(function* keepsTheOrder() {
      const giro = yield* leftOutOnly();
      yield* call("delete_account", { id: giro });
      yield* call("undo");
      fake.oddLines = [120];
      yield* sync(giro);
      expect(leftOutLines(giro)).toEqual(Array.from({ length: 100 }, (_, index) => 21 + index));
    }),
  );

  it.effect("undoes though another account has taken a left-out line's row since", () =>
    Effect.gen(function* rowTaken() {
      const giro = yield* leftOutOnly();
      const other = (yield* call("create_account", { name: "Again" })).id;
      yield* call("delete_account", { id: giro });
      const { connections } = yield* call("bank_status");
      yield* call("link_bank_account", {
        connection: present(connections[0]).id,
        providerAccount: erste.uid,
        account: other,
        historyStart: day(60),
      });
      fake.oddLines = Array.from({ length: 30 }, (_, index) => 500 + index);
      yield* sync(other);
      expect(leftOutLines(other)).toHaveLength(30);
      yield* call("undo");
      expect(leftOutLines(giro).toSorted((a, b) => Number(a) - Number(b))).toEqual(
        Array.from({ length: 100 }, (_, index) => 20 + index),
      );
    }),
  );

  it.effect("keeps an unlink unlinked on undo", () =>
    Effect.gen(function* unlinkStays() {
      const giro = yield* emptied();
      yield* call("unlink_bank_account", { account: giro });
      yield* call("undo");
      expect(yield* links()).toEqual([]);
    }),
  );
});
