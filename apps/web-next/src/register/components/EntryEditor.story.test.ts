import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { Story } from "effect/ui/testing";
import { Pane, PaneMessage } from "#pane/components/Pane";
import { draftForPayee } from "#rules/draft";
import {
  account,
  book,
  category,
  categoryGroup,
  pane,
  payee,
  registerRow,
  transaction,
} from "#testing/fixtures";
import { transactionPane, TransactionRequestSchema } from "../request.ts";
import { CreateTransaction } from "../services/CreateTransaction.ts";
import { UpdateTransaction } from "../services/UpdateTransaction.ts";
import { EntryEditor, EntryEditorEvents, EntryEditorMessage } from "./EntryEditor.ts";
import type { EntryChange } from "../entry.ts";

const row = registerRow("t", { payee: "Spar", payeeId: "spar", amount: -1234 });

const sources = {
  book,
  account: null,
  accounts: [account("checking", { name: "Checking" }), account("card", { name: "Card" })],
  groups: [categoryGroup("Living", [category("food", "Living", null, "Food")])],
  payees: [payee("spar", { name: "Spar" }), payee("billa", { name: "Billa" })],
};

const editing = Effect.fnUntraced(function* editing(edited: typeof row | null) {
  const story = yield* Story.make(EntryEditor, { ...sources, row: edited });

  return story.shared(Pane, pane);
});

const typed = (change: EntryChange) => EntryEditorMessage.UpdatedEntry({ change });

const refused = (message: string) => PaneMessage.FailedSave({ message });

describe("the entry editor", () => {
  it.effect("writes a new transaction as the named account sees it", () =>
    Effect.gen(function* creates() {
      const story = yield* editing(null);

      story
        .send(typed({ date: "2026-11-02", account: "card", counterpart: "food" }))
        .send(typed({ payment: "12.34", payee: " Kiosk " }))
        .send(EntryEditorMessage.SubmittedEntry())
        .sent(Pane, PaneMessage.StartedSave())
        .expectExact(
          CreateTransaction.make({
            params: { book: "b1" },
            payload: {
              account: "card",
              date: "2026-11-02",
              payee: "Kiosk",
              notes: null,
              amount: -1234,
              cleared: false,
              category: "food",
            },
          }),
        )
        .resolve(CreateTransaction, transaction("new"))
        .sent(Pane, PaneMessage.SucceededSave());
    }),
  );

  it.effect("tells the pane why it will not save, and writes nothing", () =>
    Effect.gen(function* refuses() {
      const story = yield* editing(null);

      story
        .send(EntryEditorMessage.SubmittedEntry())
        .sent(Pane, refused("Choose the account"))
        .send(typed({ account: "Card", payment: "lots" }))
        .send(EntryEditorMessage.SubmittedEntry())
        .sent(Pane, refused("The amount is not a number"));

      assert.strictEqual(story.model.draft.payment, "lots");
    }),
  );

  it.effect("keeps the account a transaction is seen from", () =>
    Effect.gen(function* updates() {
      const story = yield* editing(row);

      story
        .send(typed({ counterpart: "Transfer: Card" }))
        .send(EntryEditorMessage.SubmittedEntry())
        .sent(Pane, PaneMessage.StartedSave())
        .expectExact(
          UpdateTransaction.make({
            params: { book: "b1", id: "t" },
            payload: {
              account: "checking",
              date: row.date,
              payee: "Spar",
              notes: null,
              amount: -1234,
              cleared: false,
              category: null,
              transferAccount: "card",
            },
          }),
        )
        .resolve(UpdateTransaction, transaction("t"))
        .sent(Pane, PaneMessage.SucceededSave());
    }),
  );

  it.effect("starts a rule from the payee and category typed, not the ones saved", () =>
    Effect.gen(function* writesRule() {
      const story = yield* editing(row);

      story
        .send(typed({ payee: "billa", counterpart: "Food" }))
        .send(EntryEditorMessage.RequestedNewRule())
        .sent(
          Pane,
          transactionPane.open(
            TransactionRequestSchema.WritingRule({
              rule: draftForPayee("billa", "food"),
            }),
            TransactionRequestSchema.Editing({ row }),
          ),
        );
    }),
  );

  it.effect("leaves deleting to the page", () =>
    Effect.gen(function* deletes() {
      const story = yield* editing(row);

      story.send(EntryEditorMessage.ClickedDelete()).emitted(EntryEditorEvents.RequestedDelete());
    }),
  );
});
