import "./purchases-on.ts";
import { addDays, today } from "@reeve/contract/rules";
import { Effect, pipe } from "effect";
import { beforeEach, describe, expect, it } from "@effect/vitest";
import { migrations } from "../src/db/migrations.gen.ts";
import { scratch, inBook, present } from "./helpers.ts";
import type { BookInput, OperationFailure, Scratch } from "./helpers.ts";
import { writeOlderBook } from "./older-book.ts";

let s: Scratch;

let book: string;

let checking: string;

const call = inBook(
  () => s,
  () => book,
);

const TODAY = today();

const PRINTED = "REWE Markt GmbH";

beforeEach(() =>
  Effect.gen(function* setUp() {
    s = yield* scratch;
    ({ id: book } = yield* s.call("create_book", { name: "Test" }));
    checking = (yield* call("create_account", { name: "Checking" })).id;
  }),
);

const spend = (payee: string | null, amount = 1000) =>
  call("create_transaction", { account: checking, date: TODAY, amount: -amount, payee });

const add = Effect.fnUntraced(function* add(input: Partial<BookInput<"create_receipt">> = {}) {
  return (yield* call("create_receipt", { date: TODAY, payee: PRINTED, total: 1000, ...input }))
    .receipt;
});

const get = (id: string) => call("get_receipt", { id });

const link = (receipt: string, transaction: string) =>
  call("link_receipt_payment", { receipt, transaction });

const payees = Effect.fnUntraced(function* payees() {
  return (yield* call("list_payees")).map(({ name }) => name);
});

const payeeNamed = Effect.fnUntraced(function* payeeNamed(name: string) {
  return present((yield* call("list_payees")).find((each) => each.name === name)).id;
});

const product = Effect.fnUntraced(function* product(name: string) {
  return (yield* call("create_product", { name })).id;
});

const suggested = Effect.fnUntraced(function* suggested(payeeId: string, text: string) {
  const suggestions = yield* call("suggest_products", { payeeId, text });
  return suggestions.flatMap(({ productId, reason }) =>
    reason === "store-alias" ? [productId] : [],
  );
});

const remembered = Effect.fnUntraced(function* remembered(
  input: Partial<BookInput<"create_receipt">>,
  productId: string,
) {
  const receipt = yield* add({
    date: addDays(TODAY, -60),
    total: 200,
    lines: [{ text: "MILCH 1L", lineTotal: 200 }],
    ...input,
  });
  yield* call("assign_line_product", {
    line: present(receipt.lines[0]).id,
    productId,
    remember: true,
  });
  return receipt;
});

describe("a receipt whose printed store the bank names otherwise", () => {
  it.effect("takes the transaction's payee when it links itself, and the stray payee goes", () =>
    Effect.gen(function* takesThePayee() {
      const waiting = yield* add();
      expect(waiting).toMatchObject({ payee: PRINTED, printedStore: PRINTED });
      const tx = yield* spend("REWE");
      const linked = yield* get(waiting.id);
      expect(linked).toMatchObject({
        payeeId: tx.payeeId,
        payee: "REWE",
        printedStore: PRINTED,
        payments: [{ transactionId: tx.id }],
      });
      expect(yield* payees()).toEqual(["REWE"]);
    }),
  );

  it.effect("does all of it in the one step undo reverses and redo repeats", () =>
    Effect.gen(function* oneStep() {
      const waiting = yield* add();
      yield* spend("REWE");
      yield* call("undo");
      expect(yield* get(waiting.id)).toEqual(waiting);
      expect(yield* payees()).toEqual([PRINTED]);
      yield* call("redo");
      expect(yield* get(waiting.id)).toMatchObject({ payee: "REWE", printedStore: PRINTED });
      expect(yield* payees()).toEqual(["REWE"]);
    }),
  );

  it.effect("takes it when linked by hand, and keeps it when unlinked", () =>
    Effect.gen(function* byHand() {
      const tx = yield* spend("REWE", 1200);
      const { id } = yield* add();
      expect(yield* link(id, tx.id)).toMatchObject({ payee: "REWE" });
      const unlinked = yield* call("unlink_receipt_payment", { receipt: id, transaction: tx.id });
      expect(unlinked).toMatchObject({ payee: "REWE", printedStore: PRINTED, payments: [] });
    }),
  );

  it.effect("takes it when auto_match_receipts links it", () =>
    Effect.gen(function* byAutoMatch() {
      const first = yield* spend("REWE");
      const second = yield* spend("REWE");
      const { id } = yield* add();
      expect((yield* get(id)).payments).toEqual([]);
      yield* call("delete_transactions", { ids: [second.id] });
      const { linked } = yield* call("auto_match_receipts");
      expect(linked).toMatchObject([{ receiptId: id, transactionId: first.id }]);
      expect(yield* get(id)).toMatchObject({ payee: "REWE" });
    }),
  );

  it.effect("leaves the store's other receipts, and the next one lands there at once", () =>
    Effect.gen(function* theNextOne() {
      const older = yield* add({ total: 700 });
      yield* add();
      const { payeeId } = yield* spend("REWE");
      expect(yield* get(older.id)).toEqual(older);
      const next = yield* add({ payee: " rewe  markt GMBH ", total: 300 });
      expect(next).toMatchObject({ payeeId, printedStore: "rewe  markt GMBH" });
    }),
  );

  it.effect("moves with each of its store that settles, and the last takes the stray payee", () =>
    Effect.gen(function* severalAtOnce() {
      const ids: string[] = [];
      for (const total of [100, 200, 300]) {
        ids.push((yield* add({ total })).id);
      }
      const all = pipe(ids, Effect.forEach(get));
      const before = yield* all;
      yield* call("import_transactions", {
        account: checking,
        rows: [100, 200, 300].map((total) => ({ date: TODAY, amount: -total, payee: "REWE" })),
      });
      const after = yield* all;
      expect(after.map(({ payee, payments }) => [payee, payments.length])).toEqual([
        ["Rewe", 1],
        ["Rewe", 1],
        ["Rewe", 1],
      ]);
      expect(yield* payees()).toEqual(["Rewe"]);
      yield* call("undo");
      expect(yield* all).toEqual(before);
      expect(yield* payees()).toEqual([PRINTED]);
      yield* call("redo");
      expect(yield* all).toEqual(after);
      expect(yield* payees()).toEqual(["Rewe"]);
    }),
  );

  it.effect("keeps the store a person gives it when its payment changes", () =>
    Effect.gen(function* keepsThePersonsStore() {
      const tx = yield* spend("REWE");
      const { id } = yield* add();
      const center = yield* call("create_payee", { name: "REWE Center" });
      const moved = yield* call("update_receipt", { id, payeeId: center.id });
      expect(moved).toMatchObject({ payee: "REWE Center", printedStore: PRINTED });
      const changed = yield* call("link_receipt_payment", {
        receipt: id,
        transaction: tx.id,
        amount: 900,
      });
      expect(changed).toMatchObject({ payee: "REWE Center" });
      expect(yield* add({ total: 300 }), "the correction is remembered").toMatchObject({
        payee: "REWE Center",
      });
    }),
  );
});

describe("the printed store", () => {
  it.effect("is kept beside a payee given by id, and goes when the store is cleared", () =>
    Effect.gen(function* isKeptBesideAnId() {
      const rewe = yield* call("create_payee", { name: "REWE" });
      const { id, ...both } = yield* add({ payeeId: rewe.id });
      expect(both).toMatchObject({ payee: "REWE", printedStore: PRINTED });
      const byId = yield* add({ payee: null, payeeId: rewe.id });
      expect(byId).toMatchObject({ payee: "REWE", printedStore: null });
      for (const none of [{ payee: null }, { payeeId: null }]) {
        yield* call("update_receipt", { id, payeeId: rewe.id, printedStore: PRINTED });
        const cleared = yield* call("update_receipt", { id, ...none });
        expect(cleared).toMatchObject({ payeeId: null, printedStore: null });
      }
    }),
  );

  it.effect("is corrected by itself, also to the payee's own name", () =>
    Effect.gen(function* isCorrectedByItself() {
      const { id } = yield* add();
      const { payeeId } = yield* spend("REWE");
      const own = yield* call("update_receipt", { id, printedStore: "REWE" });
      expect(own).toMatchObject({ payeeId, printedStore: "REWE" });
      const other = yield* call("update_receipt", { id, printedStore: " Spar " });
      expect(other).toMatchObject({ payeeId, printedStore: "Spar" });
      expect(yield* payees()).toEqual(["REWE"]);
      expect(yield* add({ payee: "Spar", total: 300 })).toMatchObject({ payeeId });
      const gone = yield* call("update_receipt", { id, printedStore: null });
      expect(gone).toMatchObject({ payeeId, printedStore: null });
    }),
  );

  it.effect("stands beside the payee's name on a new receipt, and never picks the payee", () =>
    Effect.gen(function* standsBesideTheName() {
      const center = yield* call("create_payee", { name: "REWE Center" });
      yield* add({ payee: "REWE", payeeId: center.id, total: 700 });
      const both = yield* add({ payee: "REWE", printedStore: PRINTED, total: 300 });
      expect(both, "the payee of that name").toMatchObject({
        payee: "REWE",
        printedStore: PRINTED,
      });
      const alone = yield* add({ payee: null, printedStore: PRINTED, total: 200 });
      expect(alone).toMatchObject({ payeeId: null, printedStore: PRINTED });
    }),
  );

  it.effect("finds its receipt in a search after the payee is another", () =>
    Effect.gen(function* findsItsReceipt() {
      yield* add();
      yield* spend("REWE");
      const found = yield* call("list_receipts", { query: "markt gmbh" });
      expect(found.receipts).toMatchObject([{ payee: "REWE", printedStore: PRINTED }]);
    }),
  );

  it.effect("follows its payee through a merge and a rename, and survives its deletion", () =>
    Effect.gen(function* followsItsPayee() {
      const { payeeId } = yield* add();
      const shop = yield* call("create_payee", { name: "Corner" });
      yield* call("merge_payees", { target: shop.id, merge: [present(payeeId)] });
      yield* call("update_payee", { id: shop.id, name: "Supermarket" });
      expect(yield* add({ total: 200 })).toMatchObject({ payeeId: shop.id });
      yield* call("delete_payees", { ids: [shop.id] });
      expect(yield* add({ total: 300 })).toMatchObject({ payee: PRINTED });
      expect(yield* payees()).toEqual([PRINTED]);
    }),
  );

  it.effect("comes along in an exported and restored book", () =>
    Effect.gen(function* comesAlong() {
      const { id } = yield* add();
      const folder = yield* s.files.makeTempDirectoryScoped({ prefix: "reeve-export-" });
      const path = s.path.join(folder, "copy.sqlite");
      yield* call("export_book", { path });
      const restored = yield* s.call("restore_book", { path, name: "Restored" });
      expect(yield* s.call("get_receipt", { book: restored.id, id })).toMatchObject({
        printedStore: PRINTED,
      });
    }),
  );
});

describe("a receipt keeps its own store", () => {
  it.effect("when someone else took the payment", () =>
    Effect.gen(function* paidThroughPayPal() {
      const tx = yield* spend("PayPal");
      const { id } = yield* add();
      expect(yield* link(id, tx.id)).toMatchObject({ payee: PRINTED, printedStore: PRINTED });
      expect(new Set(yield* payees())).toEqual(new Set(["PayPal", PRINTED]));
    }),
  );

  it.effect("when it is sure only by the text the bank sent, and the payee is another", () =>
    Effect.gen(function* sureByTheBanksText() {
      const paypal = yield* call("create_payee", { name: "PayPal" });
      yield* call("create_rule", {
        conditions: [{ field: "imported_payee", op: "contains", value: "PAYPAL" }],
        actions: [{ op: "set", field: "payee", value: paypal.id }],
      });
      const { id } = yield* add();
      yield* call("import_transactions", {
        account: checking,
        rows: [{ date: TODAY, amount: -1000, payee: `PAYPAL ${PRINTED}` }],
      });
      const linked = yield* get(id);
      expect(linked.payments).toMatchObject([{ payee: "PayPal" }]);
      expect(linked.payee).toBe(PRINTED);
    }),
  );

  it.effect("when the two payees were kept apart", () =>
    Effect.gen(function* keptApart() {
      const tx = yield* spend("REWE", 1200);
      const { id, payeeId } = yield* add();
      yield* call("keep_payees_apart", { payees: [present(payeeId), present(tx.payeeId)] });
      expect(yield* link(id, tx.id)).toMatchObject({ payeeId });
    }),
  );

  it.effect("when it has none and nothing printed says which", () =>
    Effect.gen(function* hasNone() {
      const tx = yield* spend("REWE");
      const { id } = yield* add({ payee: null });
      expect(yield* link(id, tx.id)).toMatchObject({ payeeId: null, printedStore: null });
    }),
  );

  it.effect("when its payee was deleted, until it is given one", () =>
    Effect.gen(function* lostItsPayee() {
      const tx = yield* spend("REWE", 1200);
      const { id, payeeId } = yield* add();
      yield* call("delete_payees", { ids: [present(payeeId)] });
      expect(yield* link(id, tx.id)).toMatchObject({ payeeId: null, printedStore: PRINTED });
    }),
  );

  it.effect("when it was picked by id, whatever pays it", () =>
    Effect.gen(function* pickedById() {
      const city = yield* call("create_payee", { name: "REWE City" });
      const first = yield* spend("REWE", 600);
      const { receipt } = yield* call("create_receipt", {
        date: TODAY,
        payeeId: city.id,
        total: 1000,
        payments: [{ transactionId: first.id }],
      });
      expect(receipt).toMatchObject({ payee: "REWE City", printedStore: null });
      const second = yield* spend("REWE Center", 400);
      expect(yield* link(receipt.id, second.id)).toMatchObject({ payeeId: city.id });
    }),
  );

  it.effect("when a second payment comes from another similar payee", () =>
    Effect.gen(function* secondPayment() {
      const first = yield* spend("REWE", 600);
      const second = yield* spend("REWE Markt", 400);
      const moved = yield* add({ payments: [{ transactionId: first.id }] });
      expect(moved.payee).toBe("REWE");
      expect(yield* link(moved.id, second.id)).toMatchObject({ payee: "REWE" });
      const own = yield* spend(PRINTED, 600);
      const other = yield* spend("REWE Markt", 400);
      const { id } = yield* add({
        payee: null,
        payments: [{ transactionId: own.id }],
      });
      yield* call("update_receipt", { id, payee: PRINTED });
      expect(yield* link(id, other.id), "its first payment confirmed it").toMatchObject({
        payee: PRINTED,
      });
    }),
  );
});

describe("a receipt that took the payee of a look-alike", () => {
  it.effect("is put right by typing the name, and the store's other receipts never moved", () =>
    Effect.gen(function* isPutRight() {
      const older = yield* add({ payee: "Spar", total: 700 });
      const bank = yield* spend("Sparkasse");
      const { id } = yield* add({ payee: "Spar", payments: [{ transactionId: bank.id }] });
      expect((yield* get(id)).payee).toBe("Sparkasse");
      expect(yield* get(older.id)).toEqual(older);
      const fixed = yield* call("update_receipt", { id, payee: "Spar" });
      expect(fixed).toMatchObject({ payeeId: older.payeeId, printedStore: "Spar" });
      expect(yield* add({ payee: "Spar", total: 300 })).toMatchObject({ payeeId: older.payeeId });
    }),
  );

  it.effect("gets its store back by name when that payee went with it", () =>
    Effect.gen(function* getsItsStoreBack() {
      const bank = yield* spend("Sparkasse");
      const { id } = yield* add({ payee: "Spar", payments: [{ transactionId: bank.id }] });
      expect(yield* payees()).toEqual(["Sparkasse"]);
      expect(yield* call("update_receipt", { id, payee: "spar" })).toMatchObject({
        payee: "spar",
        printedStore: "Spar",
      });
    }),
  );

  it.effect("goes by another receipt printed so when no payee has the name", () =>
    Effect.gen(function* goesByAnother() {
      const spar = yield* call("create_payee", { name: "Interspar" });
      yield* add({ payee: "Spar", payeeId: spar.id, total: 700 });
      const wrong = yield* call("create_payee", { name: "Sparkasse" });
      const { id } = yield* add({ payee: "Spar", payeeId: wrong.id });
      expect(yield* call("update_receipt", { id, payee: "Spar" })).toMatchObject({
        payeeId: spar.id,
      });
    }),
  );

  it.effect("keeps the store it moved to when a whole header comes back with an edit", () =>
    Effect.gen(function* keepsItsStore() {
      const { id } = yield* add();
      const { payeeId } = yield* spend("REWE");
      const moved = yield* get(id);
      expect(moved).toMatchObject({ payeeId, payee: "REWE", printedStore: PRINTED });
      const { date, externalId, payee, printedStore, time, total } = moved;
      const asRead = { id, date, externalId, payee, payeeId, printedStore, time, total };
      const edited = { ...moved, notes: "weekly" };
      expect(yield* call("update_receipt", { ...asRead, notes: "weekly" })).toEqual(edited);
      const byName = { ...asRead, payeeId: null };
      expect(yield* call("update_receipt", byName), "its name without its id").toEqual(edited);
      expect(yield* payees()).toEqual(["REWE"]);
    }),
  );

  it.effect("gets its store back by the printed name, whatever else the edit holds", () =>
    Effect.gen(function* getsItBackInAnyEdit() {
      const { id } = yield* add();
      yield* spend("REWE");
      const fixed = yield* call("update_receipt", { id, payee: PRINTED, notes: "x", total: 900 });
      expect(fixed).toMatchObject({ payee: PRINTED, printedStore: PRINTED, notes: "x" });
    }),
  );

  it.effect("loses its store only when nothing says which", () =>
    Effect.gen(function* losesItsStore() {
      const hofer = yield* call("create_payee", { name: "Hofer" });
      const { id } = yield* add({ payee: "Hofer KG" });
      const same = yield* call("update_receipt", {
        id,
        payee: "Hofer KG",
        payeeId: null,
        notes: "x",
      });
      expect(same).toMatchObject({ payee: "Hofer KG", printedStore: "Hofer KG", notes: "x" });
      const spaced = yield* call("update_receipt", { id, payee: " hofer  KG" });
      expect(spaced, "its own name written otherwise").toEqual(same);
      const byId = yield* call("update_receipt", { id, payee: null, payeeId: hofer.id });
      expect(byId).toMatchObject({ payee: "Hofer", printedStore: "Hofer KG" });
      const cleared = yield* call("update_receipt", { id, payee: null, payeeId: null });
      expect(cleared).toMatchObject({ payeeId: null, printedStore: null });
    }),
  );

  it.effect("goes by the id when an edit gives a name too", () =>
    Effect.gen(function* goesByTheId() {
      const aldi = yield* call("create_payee", { name: "Aldi" });
      const { id } = yield* add({ payee: null, payeeId: aldi.id });
      const hofer = yield* call("create_payee", { name: "Hofer" });
      expect(yield* call("update_receipt", { id, payee: "Aldi", payeeId: hofer.id })).toMatchObject(
        { payee: "Hofer", printedStore: null },
      );
      expect(yield* payees()).toHaveLength(2);
    }),
  );

  it.effect("keeps its printed name when a header without a store comes back", () =>
    Effect.gen(function* keepsItsPrintedName() {
      const { id, payeeId } = yield* add();
      yield* call("delete_payees", { ids: [present(payeeId)] });
      const storeless = yield* get(id);
      expect(storeless).toMatchObject({ payeeId: null, printedStore: PRINTED });
      const echoed = yield* call("update_receipt", { id, payee: null, payeeId: null, total: 900 });
      expect(echoed).toMatchObject({ payeeId: null, printedStore: PRINTED, total: 900 });
    }),
  );

  it.effect("stays where a typed name put it when another similar payee pays", () =>
    Effect.gen(function* staysWhereItWasPut() {
      const { id } = yield* add();
      const typed = yield* call("update_receipt", { id, payee: "REWE City" });
      expect(typed).toMatchObject({ payee: "REWE City", printedStore: PRINTED });
      const tx = yield* spend("REWE", 1200);
      expect(yield* link(id, tx.id)).toMatchObject({ payee: "REWE City" });
    }),
  );
});

const reportOn = (payee: string) =>
  call("create_saved_report", {
    name: "That shop",
    definition: {
      version: 1,
      type: "net-worth",
      settings: { conditions: [{ field: "payee", op: "is", value: payee }] },
      scope: { accounts: { mode: "all" } },
    },
  });

const uses: readonly (readonly [
  string,
  (payee: string) => Effect.Effect<unknown, OperationFailure>,
])[] = [
  ["a transaction", () => spend(PRINTED, 50)],
  [
    "a rule",
    (payee) =>
      call("create_rule", {
        conditions: [{ field: "payee", op: "oneOf", value: [payee] }],
        actions: [{ op: "set", field: "notes", value: "food" }],
      }),
  ],
  [
    "a schedule",
    () =>
      call("create_schedule", {
        name: "Weekly box",
        account: checking,
        payee: PRINTED,
        amount: -4200,
        date: addDays(TODAY, 20),
        frequency: "monthly",
      }),
  ],
  ["a description", (id) => call("update_payee", { id, description: "The one downtown" })],
  ["a star", (id) => call("update_payee", { id, favorite: true })],
  ["learning turned off", (id) => call("update_payee", { id, learnCategories: false })],
  ["a saved report", reportOn],
  [
    "a widget",
    (payee) =>
      Effect.gen(function* onAWidget() {
        const report = yield* reportOn(payee);
        const [page] = yield* call("list_dashboard_pages");
        yield* call("add_widget", {
          pageId: present(page).id,
          type: "net-worth-card",
          reportId: report.id,
          config: {
            version: 1,
            title: null,
            presentation: {},
            scope: { accounts: { mode: "inherit" } },
          },
        });
        yield* call("delete_saved_report", { id: report.id });
      }),
  ],
  [
    "a payee it is kept apart from",
    (payee) =>
      Effect.gen(function* apartFromAnother() {
        const other = yield* call("create_payee", { name: "REWE Reisen" });
        return yield* call("keep_payees_apart", { payees: [payee, other.id] });
      }),
  ],
];

describe("a stray payee that something else uses", () => {
  it.effect.each(uses)("stays for %s after its last receipt moves", ([_, use]) =>
    Effect.gen(function* stays() {
      const tx = yield* spend("REWE", 1200);
      const { id, payeeId } = yield* add();
      yield* use(present(payeeId));
      expect(yield* link(id, tx.id)).toMatchObject({ payee: "REWE" });
      expect(yield* payeeNamed(PRINTED)).toBe(payeeId);
    }),
  );

  it.effect("keeps what it remembers, and the store learns it for the receipt's lines", () =>
    Effect.gen(function* keepsItsAliases() {
      const milk = yield* product("Milk");
      const bread = yield* product("Bread");
      const first = yield* remembered({}, milk);
      yield* remembered({ lines: [{ text: "BROT", lineTotal: 200 }] }, bread);
      yield* spend(PRINTED, 50);
      const tx = yield* spend("REWE", 200);
      yield* link(first.id, tx.id);
      const stray = present(first.payeeId);
      const rewe = present(tx.payeeId);
      expect(yield* suggested(stray, "MILCH 1L")).toEqual([milk]);
      expect(yield* suggested(rewe, "MILCH 1L")).toEqual([milk]);
      expect(yield* suggested(rewe, "BROT")).toEqual([]);
    }),
  );
});

describe("what was remembered under the stray payee", () => {
  it.effect("is found under the store: products and prices", () =>
    Effect.gen(function* isFoundUnderTheStore() {
      const milk = yield* product("Milk");
      const bread = yield* product("Bread");
      const first = yield* remembered({}, milk);
      yield* call("update_product", {
        id: bread,
        aliases: [{ payeeId: first.payeeId, text: "BROT" }],
      });
      const tx = yield* spend("REWE", 200);
      yield* link(first.id, tx.id);
      expect(yield* payees()).toEqual(["REWE"]);
      const rewe = present(tx.payeeId);
      expect(yield* suggested(rewe, "BROT"), "also what its lines did not use").toEqual([bread]);
      expect(yield* call("get_product", { id: milk })).toMatchObject({
        stores: [{ payeeId: rewe, payee: "REWE" }],
      });
      const next = yield* add({ total: 210, lines: [{ text: "Milch 1l", lineTotal: 210 }] });
      expect(next).toMatchObject({ payeeId: rewe, lines: [{ productId: milk }] });
    }),
  );

  const lookedUp = Effect.fnUntraced(function* lookedUp(payeeId: string) {
    const { lines } = yield* add({
      payee: null,
      payeeId,
      date: addDays(TODAY, -90),
      lines: [
        { text: "MILCH", lineTotal: 500 },
        { text: "MILCH", code: "123", lineTotal: 500 },
      ],
    });
    return lines.map(({ productId }) => productId);
  });

  const ways: readonly (readonly [
    string,
    (stray: string, rewe: string) => Effect.Effect<unknown, OperationFailure>,
  ])[] = [
    ["a merge", (stray, rewe) => call("merge_payees", { target: rewe, merge: [stray] })],
    [
      "the copy a moved receipt makes",
      () =>
        Effect.gen(function* byAMove() {
          yield* add({ total: 700 });
          const tx = yield* spend("REWE", 1200);
          const { id } = yield* add({
            lines: [{ text: "MILCH", code: "123", lineTotal: 1000 }],
          });
          yield* link(id, tx.id);
        }),
    ],
  ];

  const stores = Effect.fnUntraced(function* stores() {
    const rewe = (yield* call("create_payee", { name: "REWE" })).id;
    const stray = (yield* call("create_payee", { name: PRINTED })).id;
    return { rewe, stray, milk: yield* product("Milk"), oat: yield* product("Oat drink") };
  });

  it.effect.each(ways)("gives way to the store's product of the same text, in %s", ([_, bring]) =>
    Effect.gen(function* givesWayByText() {
      const { rewe, stray, milk, oat } = yield* stores();
      yield* call("update_product", { id: milk, aliases: [{ payeeId: rewe, text: "MILCH" }] });
      yield* call("update_product", {
        id: oat,
        aliases: [{ payeeId: stray, text: "MILCH", code: "123" }],
      });
      yield* bring(stray, rewe);
      expect(yield* lookedUp(rewe)).toEqual([milk, milk]);
    }),
  );

  it.effect.each(ways)("gives way to the store's product of the same code, in %s", ([_, bring]) =>
    Effect.gen(function* givesWayByCode() {
      const { rewe, stray, milk, oat } = yield* stores();
      const vollmilch = { text: "VOLLMILCH", code: "123" };
      yield* call("update_product", { id: milk, aliases: [{ payeeId: rewe, ...vollmilch }] });
      yield* call("update_product", {
        id: oat,
        aliases: [{ payeeId: stray, text: "MILCH", code: "123" }],
      });
      yield* bring(stray, rewe);
      expect(yield* lookedUp(rewe)).toEqual([null, milk]);
    }),
  );

  it.effect.each(ways)("rejects nothing the store accepted, in %s", ([_, bring]) =>
    Effect.gen(function* rejectsNothingAccepted() {
      const { rewe, stray, milk } = yield* stores();
      yield* call("update_product", {
        id: milk,
        aliases: [{ payeeId: rewe, text: "MILCH", code: "123" }],
      });
      yield* call("update_product", {
        id: milk,
        aliases: [{ payeeId: stray, text: "MILCH", rejected: true }],
      });
      yield* bring(stray, rewe);
      expect(yield* lookedUp(rewe)).toEqual([milk, milk]);
    }),
  );

  it.effect.each(ways)("keeps a text and a code of it apart as they were, in %s", ([_, bring]) =>
    Effect.gen(function* keepsThemApart() {
      const { rewe, stray, milk, oat } = yield* stores();
      yield* call("update_product", { id: milk, aliases: [{ payeeId: stray, text: "MILCH" }] });
      yield* call("update_product", {
        id: oat,
        aliases: [{ payeeId: stray, text: "MILCH", code: "123" }],
      });
      const before = yield* lookedUp(stray);
      yield* bring(stray, rewe);
      expect(yield* lookedUp(rewe)).toEqual(before);
    }),
  );
});

const COLUMNS = "id, payee_id, date, total, created_at";

const values = (id: string) => `'${id}', 'stray', 20260101, 1000, 0`;

describe("a receipt from before reeve kept the printed store", () => {
  const PRINTED_STORE = migrations.findIndex(({ sql }) => sql.includes("printed_store"));

  const older = (steps: readonly string[]) => {
    writeOlderBook(
      s.path.join(s.home, "books", "older.sqlite"),
      PRINTED_STORE,
      `INSERT OR IGNORE INTO undo_state (id, group_id, stack, active) VALUES (1, 1, 'undo', 0);
       INSERT INTO settings (key, value) VALUES ('homeInitializedVersion', '1');
       INSERT INTO payees (id, name) VALUES ('stray', '${PRINTED}'), ('corner', 'Corner');
       INSERT INTO receipts (${COLUMNS}) VALUES (${values("paper")}), (${values("second")});
       INSERT INTO receipts (id, date, total, created_at) VALUES ('storeless', 20260101, 5, 0);
       ${steps
         .map(
           (step, index) => `INSERT INTO undo_log (group_id, stack, statement)
             VALUES (${index + 1}, 'undo', '${step.replaceAll("'", "''")}');`,
         )
         .join("\n")}`,
    );
    book = "older";
  };

  it.effect("has its payee's name for one, and moves as the others do", () =>
    Effect.gen(function* fromBefore() {
      older([]);
      expect(yield* get("paper")).toMatchObject({ payee: PRINTED, printedStore: PRINTED });
      expect(yield* get("storeless")).toMatchObject({ payeeId: null, printedStore: null });
      const account = (yield* call("create_account", { name: "Checking" })).id;
      const { id } = yield* call("create_transaction", {
        account,
        date: "2026-01-01",
        amount: -1000,
        payee: "REWE",
      });
      expect(yield* link("paper", id)).toMatchObject({ payee: "REWE", printedStore: PRINTED });
      expect(yield* get("second")).toMatchObject({ payee: PRINTED, printedStore: PRINTED });
    }),
  );

  it.effect("has the name of the payee a step from before brings back, and only then", () =>
    Effect.gen(function* stepsFromBefore() {
      older([
        `INSERT INTO "receipts" (rowid, ${COLUMNS}) VALUES (9, ${values("deleted")})`,
        `UPDATE "receipts" SET "payee_id" = 'corner' WHERE rowid = 1`,
        `UPDATE "payees" SET "name" = 'Rewe Nord' WHERE rowid = 1`,
      ]);
      const names = Effect.fnUntraced(function* names(id: string) {
        const { payee, printedStore } = yield* get(id);
        return [payee, printedStore];
      });
      expect(yield* names("second")).toEqual([PRINTED, PRINTED]);
      yield* call("undo");
      expect(yield* names("second")).toEqual(["Rewe Nord", "Rewe Nord"]);
      yield* call("undo");
      expect(yield* names("paper")).toEqual(["Corner", "Corner"]);
      yield* call("undo");
      expect(yield* names("deleted")).toEqual(["Rewe Nord", "Rewe Nord"]);
      for (const _ of [1, 2, 3]) {
        yield* call("redo");
      }
      expect(yield* names("paper")).toEqual([PRINTED, PRINTED]);
      expect(yield* names("storeless")).toEqual([null, null]);
    }),
  );
});
