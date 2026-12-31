import type { Rule, TransactionRules as RulesBehind } from "@reeve/contract/catalog";
import { describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { OpenBook } from "#books/components/OpenBook";
import { book, category, categoryGroup, payee } from "#testing/fixtures";
import { TransactionRules, TransactionRulesEvents } from "./TransactionRules.ts";

const rule = (id: string, sets: string): Rule => ({
  id,
  stage: "default",
  conditionsOp: "and",
  conditions: [{ field: "payee", op: "is", value: "spar" }],
  actions: [{ op: "set", field: "category", value: sets }],
});

const shown = Effect.fnUntraced(function* shown(behind: RulesBehind) {
  const scene = yield* HtmlScene.make(TransactionRules, { transaction: "t", account: "a" });

  return scene
    .shared(OpenBook, book)
    .loaded("accounts", [])
    .loaded("categories", [
      categoryGroup("Living", [
        category("food", "Living", null, "Food"),
        category("fun", "Living", null, "Fun"),
      ]),
    ])
    .loaded("payees", [payee("spar", { name: "Spar" })])
    .loaded("behind", behind);
});

const region = HtmlLocator.role("region", { name: "Rules" });

const ruleNamed = (name: string) => HtmlLocator.role("button", { name: new RegExp(name, "u") });

describe("the rules behind a transaction", () => {
  it.effect("says so when none applies, and offers one", () =>
    Effect.gen(function* none() {
      const scene = yield* shown({ origin: "entered", applied: [], matching: [] });

      scene
        .expect(region)
        .toHaveText(/No rule applies to this transaction\..*as entered, without its category/u)
        .click(HtmlLocator.role("button", { name: "Add a rule" }))
        .emitted(TransactionRulesEvents.RequestedAdd());
    }),
  );

  it.effect("tells what each rule changed, and which change is gone since", () =>
    Effect.gen(function* tells() {
      const food = rule("r1", "food");

      const scene = yield* shown({
        origin: "imported",
        applied: [
          {
            rule: food,
            changes: [
              { field: "category", from: null, to: "Food", holds: true },
              { field: "notes", from: null, to: "shop", holds: false },
            ],
          },
        ],
        matching: [food, rule("r2", "fun")],
      });

      scene
        .expect(region)
        .toHaveText(
          /How it got here.*Category: none → Food.*Notes: none → shop \(changed since\).*Also matches now/u,
        )
        .expect(ruleNamed("Spar.*Food"))
        .toHaveCount(1)
        .click(ruleNamed("Spar.*Fun"))
        .emitted(TransactionRulesEvents.RequestedRule({ rule: rule("r2", "fun") }));
    }),
  );
});
