import { Effect } from "effect";
import { beforeEach, expect, it } from "@effect/vitest";
import { scratch, writeOlderRule, present } from "../helpers.ts";
import type { RuleCondition, RuleAction, Scratch } from "../helpers.ts";

let s: Scratch;

let food: string;

beforeEach(() =>
  Effect.gen(function* setUp() {
    s = yield* scratch;

    const categories = (yield* s.call("list_categories")).flatMap((group) => group.categories);

    food = present(categories.find((each) => each.name === "Food")).id;
  }),
);

const setsNotes: RuleAction[] = [{ op: "set", field: "notes", value: "seen" }];

const namesPayee = (value: string): RuleCondition[] => [{ op: "is", field: "payee", value }];

it.effect.each<[string, Record<string, unknown>]>([
  ["payee", { conditions: namesPayee("gone"), actions: setsNotes }],
  [
    "category",
    {
      conditions: [{ op: "contains", field: "notes", value: "x" }],
      actions: [{ op: "set", field: "category", value: "gone" }],
    },
  ],
  [
    "group",
    { conditions: [{ op: "is", field: "category_group", value: "gone" }], actions: setsNotes },
  ],
  [
    "account",
    { conditions: [{ op: "oneOf", field: "account", value: ["gone"] }], actions: setsNotes },
  ],
])("refuses a rule that names a missing %s", ([_name, rule]) =>
  Effect.gen(function* refusesARuleThatNamesA() {
    expect((yield* s.fails("create_rule", rule))._tag).toBe("NotFound");
    expect(yield* s.call("list_rules")).toEqual([]);
  }),
);

it.effect("still reads text conditions on id fields as text", () =>
  Effect.gen(function* stillReadsTextConditionsOnId() {
    const rule = yield* s.call("create_rule", {
      conditions: [{ op: "contains", field: "payee", value: "shop" }],
      actions: setsNotes,
    });

    expect(present(rule.conditions[0]).value).toBe("shop");
  }),
);

it.effect("refuses an update that names something missing", () =>
  Effect.gen(function* refusesAnUpdateThatNamesSomething() {
    const rule = yield* s.call("create_rule", {
      conditions: [{ op: "contains", field: "notes", value: "x" }],
      actions: setsNotes,
    });

    yield* s.fails("update_rule", {
      id: rule.id,
      actions: [{ op: "set", field: "category", value: "gone" }],
    });
    expect((yield* s.call("get_rule", { id: rule.id })).actions).toEqual(setsNotes);
  }),
);

it.effect("lets a rule from an older book be edited with the name it already had", () =>
  Effect.gen(function* letsARuleFromAnOlder() {
    const rule = yield* s.call("create_rule", {
      conditions: [{ op: "contains", field: "notes", value: "x" }],
      actions: [{ op: "set", field: "category", value: food }],
    });

    const stale = [{ op: "set", field: "category", value: "gone" }];
    writeOlderRule((yield* s.call("get_book")).file, rule.id, stale);

    const edited = yield* s.call("update_rule", {
      id: rule.id,
      conditions: [{ op: "contains", field: "notes", value: "y" }],
    });

    expect(edited.actions).toEqual(stale);
  }),
);

it.effect("refuses a payee rename rule to a missing payee", () =>
  Effect.gen(function* refusesAPayeeRenameRuleTo() {
    const failure = yield* s.fails("create_payee_rename_rule", { fromNames: ["x"], to: "gone" });
    expect(failure._tag).toBe("NotFound");
    expect(yield* s.call("list_rules")).toEqual([]);
  }),
);
