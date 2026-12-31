import { assert, describe, it } from "@effect/vitest";
import { FEATURES } from "@reeve/contract/features";
import { Effect } from "effect";
import { Story } from "effect/ui/testing";
import { OpenBook } from "#books/components/OpenBook";
import { Pane, PaneMessage } from "#pane/components/Pane";
import { AppRoute } from "#routes";
import { Screen } from "#shell/components/Screen";
import { book, pane, registerRow } from "#testing/fixtures";
import { transactionPane, TransactionRequestSchema } from "../request.ts";
import { RegisterPageMessage } from "./register-page.ts";
import { RegisterPageNoDeps } from "./RegisterPage.ts";

const rows = [registerRow("a"), registerRow("b"), registerRow("c")] as const;

const route = (account: string) => AppRoute.Register({ params: { account } });

const categorizing = { ...pane, request: TransactionRequestSchema.Categorizing() };

const page = Effect.gen(function* page() {
  const story = yield* Story.make(RegisterPageNoDeps, { route: route("all") });

  story.shared(OpenBook, book);

  if (FEATURES.purchases) {
    story.keepPending("receipts");
  }

  return story
    .keepPending("accounts")
    .keepPending("categories")
    .keepPending("payees")
    .keepPending("register")
    .keepPending("activity")
    .shared(Screen, { phone: false })
    .shared(Pane, { ...pane, open: false });
});

const selecting = Effect.gen(function* selecting() {
  const story = yield* page;

  return story.send(RegisterPageMessage.ToggledRows({ rows: [rows[0], rows[1]] }));
});

const idsIn = (story: {
  readonly model: { readonly selection: readonly { readonly id: string }[] };
}) => story.model.selection.map(({ id }) => id);

describe("a row and the selection it is in", () => {
  it.effect("a row opens by itself, or as the selection when it is one of several", () =>
    Effect.gen(function* opens() {
      const story = yield* selecting;

      story
        .send(RegisterPageMessage.ClickedRow({ row: rows[2] }))
        .sent(Pane, transactionPane.open(TransactionRequestSchema.Editing({ row: rows[2] })))
        .send(RegisterPageMessage.ClickedRow({ row: rows[1] }))
        .sent(Pane, transactionPane.open(TransactionRequestSchema.Categorizing()));
    }),
  );

  it.effect("clears at once with no pane over it", () =>
    Effect.gen(function* clears() {
      const story = yield* selecting;

      story.send(RegisterPageMessage.RequestedClear());
      assert.deepStrictEqual(idsIn(story), []);
    }),
  );

  it.effect("keeps the selection until its pane has let go of it", () =>
    Effect.gen(function* asks() {
      const story = yield* selecting;

      story
        .shared(Pane, categorizing)
        .send(RegisterPageMessage.RequestedClear())
        .sent(Pane, PaneMessage.RequestedClose())
        .shared(Pane, { ...categorizing, asking: true });
      assert.deepStrictEqual(idsIn(story), ["a", "b"]);

      story.shared(Pane, { ...pane, open: false });
      assert.deepStrictEqual(idsIn(story), []);
    }),
  );

  it.effect("keeps it for good when a person keeps editing", () =>
    Effect.gen(function* keeps() {
      const story = yield* selecting;

      story
        .shared(Pane, categorizing)
        .send(RegisterPageMessage.RequestedClear())
        .sent(Pane, PaneMessage.RequestedClose())
        .shared(Pane, { ...categorizing, asking: true })
        .shared(Pane, categorizing)
        .shared(Pane, { ...pane, open: false });
      assert.deepStrictEqual(idsIn(story), ["a", "b"]);
    }),
  );
});

describe("what a change of accounts resets", () => {
  it.effect("drops the selection, the longer list and the pane, and keeps the search", () =>
    Effect.gen(function* rescopes() {
      const story = yield* selecting;

      story
        .send(RegisterPageMessage.UpdatedQuery({ query: "spar" }))
        .keepPending("register")
        .send(RegisterPageMessage.ClickedLoadMore())
        .keepPending("register")
        .props({ route: route("checking") })
        .keepPending("register")
        .keepPending("activity")
        .sent(Pane, PaneMessage.LeftPage());

      if (FEATURES.purchases) {
        story.keepPending("receipts");
      }

      assert.deepInclude(story.model, { query: "spar", limit: 200, selection: [] });
    }),
  );
});

describe("after transactions are deleted", () => {
  it.effect("the pane on one of them closes, and only they leave the selection", () =>
    Effect.gen(function* closes() {
      const story = yield* selecting;

      story
        .shared(Pane, { ...pane, request: TransactionRequestSchema.Editing({ row: rows[0] }) })
        .send(RegisterPageMessage.RequestedDelete({ ids: ["a"] }))
        .send(RegisterPageMessage.DeletedTransactions())
        .sent(Pane, PaneMessage.CancelledEditor());
      assert.deepStrictEqual(idsIn(story), ["b"]);
    }),
  );

  it.effect("the pane on another one stays, edits and all", () =>
    Effect.gen(function* stays() {
      const story = yield* selecting;

      story
        .shared(Pane, { ...pane, request: TransactionRequestSchema.Editing({ row: rows[2] }) })
        .send(RegisterPageMessage.RequestedDelete({ ids: ["a", "b"] }))
        .send(RegisterPageMessage.DeletedTransactions());
      assert.deepStrictEqual(idsIn(story), []);
    }),
  );
});
