import type { Schedule } from "@reeve/contract/catalog";
import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { HttpApiClientError } from "effect/http-api";
import { Component } from "effect/ui";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";
import { OpenBook } from "#books/components/OpenBook";
import { Pane, PaneMessage } from "#pane/components/Pane";
import { Notify } from "#toasts/services/Notify";
import { book, pane, payee } from "#testing/fixtures";
import type { RuleDraft } from "../draft.ts";
import { draftForPayee } from "../draft.ts";
import { ApplyRules } from "../services/ApplyRules.ts";
import { CreateRule } from "../services/CreateRule.ts";
import { UpdateRule } from "../services/UpdateRule.ts";
import { RuleEditor } from "./RuleEditor.ts";

const FOOD = {
  id: "food",
  groupId: "usual",
  parentId: null,
  name: "Food",
  isIncome: false,
  notes: null,
  description: null,
  hidden: false,
  sortOrder: 0,
};

const USUAL = {
  id: "usual",
  name: "Usual",
  description: null,
  isIncome: false,
  hidden: false,
  sortOrder: 0,
  notes: null,
  categories: [FOOD],
};

const grocerRow = {
  transactionId: "t1",
  postingId: "p1",
  accountId: "checking",
  accountName: "Checking",
  date: "2026-03-05",
  payeeId: "grocer",
  payee: "Corner Grocer",
  notes: null,
  amount: -4520,
  cleared: false,
  reconciled: false,
  scheduleId: null,
  counterpart: { kind: "uncategorized" },
  splits: [],
  balance: null,
} as const;

const rent: Schedule = {
  id: "s1",
  name: "Rent",
  ruleId: "r1",
  nextDate: null,
  completed: false,
  postsTransaction: false,
  payeeId: "grocer",
  payee: "Corner Grocer",
  accountId: null,
  account: null,
  amount: null,
  date: "2026-03-05",
  dateOp: "is",
  categoryId: null,
  notes: null,
  description: "2026-03-05",
  status: "due",
};

const button = (label: string) => HtmlLocator.role("button", { name: label });

const editor = (
  rule: RuleDraft,
  preview: { transactions: number; recategorizes?: number },
  schedules: readonly Schedule[] = [],
) =>
  HtmlScene.make(RuleEditor, { rule, scope: "all" }).pipe(
    Effect.map((scene) =>
      scene
        .shared(OpenBook, book)
        .loaded("accounts", [])
        .loaded("categories", [USUAL])
        .loaded("payees", [payee("grocer", { name: "Corner Grocer" })])
        .loaded("rules", [])
        .loaded("schedules", schedules)
        .loaded("preview", { rows: [grocerRow], total: preview.transactions, ...preview })
        .shared(Pane, pane),
    ),
  );

const drafted = draftForPayee("grocer", "food");

const saved = (recategorized: readonly string[]) => ({
  id: "r1",
  stage: "default" as const,
  conditionsOp: "and" as const,
  conditions: drafted.conditions ?? [],
  actions: drafted.actions ?? [],
  recategorized,
  categorized: [],
});

describe("RuleEditor", () => {
  it.effect("shows what it matches, with the money of each, and what saving will do", () =>
    Effect.gen(function* previews() {
      const scene = yield* editor(drafted, { transactions: 3, recategorizes: 1 });

      scene
        .expect(Locator.text("3 existing transactions match."))
        .toExist()
        .expect(Locator.text("Saving will set Food on 1 of them."))
        .toExist()
        .expect(Locator.text("-45.20"))
        .toExist()
        .expect(Locator.text("03/05/2026, uncategorized"))
        .toExist();
    }),
  );

  it.effect("saves a new rule, says what it recategorized, and only then lets the pane go", () =>
    Effect.gen(function* saves() {
      const scene = yield* editor(drafted, { transactions: 1, recategorizes: 1 });

      scene
        .click(button("Save rule"))
        .sent(Pane, PaneMessage.StartedSave())
        .expectExact(
          CreateRule.make({
            params: { book: "b1" },
            payload: {
              stage: "default",
              conditionsOp: "and",
              conditions: [{ field: "payee", op: "is", value: "grocer" }],
              actions: [{ op: "set", field: "category", value: "food" }],
              recategorize: true,
            },
          }),
        )
        .resolve(CreateRule, saved(["t1"]))
        .expectExact(Notify.make({ title: "Set Food on 1 transaction", type: "success" }))
        .resolve(Notify, Component.noop)
        .sent(Pane, PaneMessage.SucceededSave());
    }),
  );

  it.effect("Save and apply saves without recategorizing, then applies", () =>
    Effect.gen(function* applies() {
      const scene = yield* editor(drafted, { transactions: 1 });

      scene
        .click(button("Save and apply"))
        .sent(Pane, PaneMessage.StartedSave())
        .resolve(CreateRule, saved([]))
        .resolve(ApplyRules, { updated: [], deleted: ["t1"] })
        .expectExact(Notify.make({ title: "Applied the rule to 1 transaction", type: "success" }))
        .resolve(Notify, Component.noop)
        .sent(Pane, PaneMessage.SucceededSave());
    }),
  );

  it.effect("asks once more, with the count, before a rule deletes transactions", () =>
    Effect.gen(function* confirms() {
      const rule = { ...drafted, actions: [{ op: "delete-transaction" as const }] };
      const scene = yield* editor(rule, { transactions: 3 });

      scene
        .expect(Locator.text("Save and apply would delete 3 transactions."))
        .toExist()
        .click(button("Save and apply"));
      assert.isUndefined(scene.query(button("Save and apply")));
      scene
        .click(button("Delete 3 transactions"))
        .sent(Pane, PaneMessage.StartedSave())
        .expectExact(CreateRule)
        .fail(CreateRule, new HttpApiClientError.HttpApiClientError({ kind: "TransportError" }))
        .sent(Pane, PaneMessage.FailedSave({ message: "Can't reach reeve" }));
    }),
  );

  it.effect("keeps what a schedule owns, and still lets the rest change", () =>
    Effect.gen(function* locks() {
      const rule: RuleDraft = {
        ...drafted,
        id: "r1",
        actions: [
          { op: "link-schedule", value: "s1" },
          { op: "append-notes", value: "x" },
        ],
      };

      const scene = yield* editor(rule, { transactions: 0 }, [rent]);

      assert.isUndefined(scene.query(button("Remove condition")));
      assert.isDefined(scene.query(button("Remove action")));
      scene
        .click(button("Save rule"))
        .sent(Pane, PaneMessage.StartedSave())
        .expectExact(UpdateRule)
        .resolve(UpdateRule, saved([]))
        .sent(Pane, PaneMessage.SucceededSave());
    }),
  );
});
