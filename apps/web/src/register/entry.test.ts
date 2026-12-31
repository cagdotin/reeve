import { assert, describe, it } from "@effect/vitest";
import { Schema } from "effect";
import { account, book, category, categoryGroup, registerRow } from "#testing/fixtures";
import { counterpartChoices } from "./choices.ts";
import {
  changed,
  createInput,
  draftFrom,
  leftToSplit,
  planEntry,
  splitUp,
  updateInput,
  withLine,
  withNewLine,
  withoutLine,
} from "./entry.ts";
import type { EntryDraft } from "./entry.ts";

const TODAY = "2026-11-02";

const groups = [
  categoryGroup("Living", [
    category("food", "Living", null, "Food"),
    category("fruit", "Living", "food", "Fruit"),
  ]),
];

const accounts = [account("checking"), account("card"), account("old", { closed: true })];

const choices = counterpartChoices({ row: null, groups, accounts, owner: "checking" });

const blank = draftFrom({ book, row: null, account: "Checking", today: TODAY });

const plan = (change: Partial<EntryDraft>, owner: string | undefined = "checking") =>
  planEntry({ book, choices, owner, draft: { ...blank, ...change } });

const refusal = (change: Partial<EntryDraft>) => {
  const answer = plan(change);

  return answer.kind === "refuse" ? answer.reason : null;
};

const valueOf = (change: Partial<EntryDraft>) => {
  const answer = plan(change);

  return answer.kind === "save" ? answer.value : assert.fail(answer.reason);
};

describe("what an entry can go against", () => {
  it("offers categories as a tree and every other open account", () => {
    assert.deepStrictEqual(choices, [
      { value: "split", label: "Split transaction" },
      { value: "c:food", label: "Food", depth: 0, group: "Living" },
      { value: "c:fruit", label: "Fruit", depth: 1, group: "Living" },
      { value: "t:card", label: "Transfer: card", group: "Transfer to/from" },
    ]);
  });

  it("keeps a side the lists do not have, as opening balances", () => {
    const row = registerRow("t", { counterpart: { kind: "other", id: "eq", name: "Opening" } });
    const held = counterpartChoices({ row, groups, accounts, owner: "checking" });
    const draft = draftFrom({ book, row, account: "Checking", today: TODAY });
    const answer = planEntry({ book, choices: held, owner: "checking", draft });

    assert.strictEqual(answer.kind === "save" ? answer.value.category : null, "eq");
  });
});

describe("reading an entry", () => {
  it("signs a payment and a deposit as the account sees them", () => {
    assert.strictEqual(valueOf({ payment: "12.34" }).amount, -1234);
    assert.strictEqual(valueOf({ deposit: "1,250.00" }).amount, 125_000);
    assert.strictEqual(valueOf({ payment: "10+2.5" }).amount, -1250);
    assert.strictEqual(valueOf({}).amount, 0);
  });

  it("empties the other side when one is typed, and only then", () => {
    const paid = changed(blank, { payment: "5" });

    assert.strictEqual(changed(paid, { deposit: "7" }).payment, "");
    assert.strictEqual(changed(paid, { deposit: "" }).payment, "5");
    assert.strictEqual(changed(paid, { payee: "Spar" }).payment, "5");
  });

  it("finds a category or a transfer by its name, whatever its case", () => {
    assert.deepInclude(valueOf({ counterpart: " food" }), {
      category: "food",
      transferAccount: null,
    });
    assert.deepInclude(valueOf({ counterpart: "transfer: CARD" }), {
      category: null,
      transferAccount: "card",
    });
  });

  it("says what is wrong instead of guessing", () => {
    assert.strictEqual(refusal({ payment: "lots" }), "The amount is not a number");
    assert.strictEqual(refusal({ counterpart: "Fod" }), 'No category or account "Fod"');
    assert.strictEqual(refusal({ counterpart: "Split transaction" }), "Add split lines");
    assert.deepStrictEqual(planEntry({ book, choices, owner: undefined, draft: blank }), {
      kind: "refuse",
      reason: "Choose the account",
    });
  });
});

describe("splitting an entry", () => {
  const whole = splitUp({ ...blank, payment: "30.00", counterpart: "Food" }, book);

  it("starts from the category and the whole amount", () => {
    assert.deepStrictEqual(whole.lines, [
      { key: 0, counterpart: "Food", amount: "-30.00", memo: "" },
    ]);
    assert.strictEqual(leftToSplit(whole, book), 0);
  });

  it("puts what is left on a new line, and refuses lines that do not add up", () => {
    const less = withLine(whole, 0, { amount: "-10.00" });
    const two = withNewLine(less, book);

    assert.strictEqual(refusal(less), "The split lines add up to -10.00, not -30.00");
    assert.deepStrictEqual(
      valueOf(withLine(two, 1, { counterpart: "Fruit", memo: " apples " })).splits,
      [
        { category: "food", transferAccount: null, amount: -1000, memo: null },
        { category: "fruit", transferAccount: null, amount: -2000, memo: "apples" },
      ],
    );
    assert.deepStrictEqual(withoutLine(two, 0).lines, [
      { key: 1, counterpart: "", amount: "-20.00", memo: "" },
    ]);
    assert.strictEqual(refusal(withLine(two, 1, { amount: "x" })), '"x" is not an amount');
  });

  const Cents = Schema.Int.pipe(
    Schema.check(Schema.isBetween({ minimum: -500_000, maximum: 500_000 })),
  );

  it.prop(
    "a new line always completes the split",
    { total: Cents, amounts: Schema.Array(Cents) },
    ({ amounts, total }) => {
      let draft: EntryDraft = {
        ...blank,
        counterpart: "Split transaction",
        payment: total < 0 ? String(-total / 100) : "",
        deposit: total > 0 ? String(total / 100) : "",
      };

      for (const amount of amounts) {
        draft = withNewLine(draft, book);
        draft = withLine(draft, draft.lines.at(-1)?.key ?? 0, { amount: String(amount / 100) });
      }

      const complete = withNewLine(draft, book);

      assert.strictEqual(leftToSplit(complete, book), 0);
      assert.strictEqual(plan(complete).kind, "save");
      assert.strictEqual(new Set(complete.lines.map(({ key }) => key)).size, complete.lines.length);
    },
  );

  it.prop(
    "a transaction opened and saved unchanged keeps its amount",
    { amount: Cents },
    ({ amount }) => {
      const row = registerRow("t", { amount, payee: "Spar", notes: "n" });

      assert.deepInclude(valueOf(draftFrom({ book, row, account: "Checking", today: TODAY })), {
        amount,
        payee: "Spar",
        notes: "n",
        date: row.date,
      });
    },
  );
});

describe("writing an entry", () => {
  it("leaves an empty category out of a new one, and clears it on an old one", () => {
    const value = valueOf({ payment: "1" });

    assert.notProperty(createInput(value), "category");
    assert.notProperty(createInput(value), "splits");
    assert.deepInclude(updateInput(value), { category: null, transferAccount: null });
  });

  it("sends a split's lines alone", () => {
    const value = valueOf(splitUp({ ...blank, payment: "1", counterpart: "Food" }, book));

    assert.notProperty(createInput(value), "category");
    assert.notProperty(updateInput(value), "category");
    assert.property(updateInput(value), "splits");
  });
});
