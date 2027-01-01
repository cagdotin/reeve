import type { Tag } from "@reeve/contract/catalog";
import { assert, describe, it } from "@effect/vitest";
import { Schema } from "effect";
import { book } from "#testing/fixtures";
import { ageTicks, TARGET_AGE } from "./age.ts";
import { readNumber, writtenNumber } from "./assumptions.ts";
import { budgetCsv, csvFileName } from "./budget-csv.ts";
import {
  BLANK_CONDITION,
  conditionText,
  keyedConditions,
  withField,
  withOp,
  withValue,
} from "./conditions.ts";
import { summaryInput } from "@reeve/contract/report-inputs";
import { savedEntries } from "./library.ts";
import { layerRange, layersOf } from "./sankey.ts";
import { newReportName } from "./saving.ts";
import { ReportSource } from "./source.ts";
import { summaryText } from "./summary.ts";
import { matchingTags, newTag, tagChange, tagDraftOf } from "./tags.ts";

const names = {
  accounts: new Map([["a", "Checking"]]),
  categories: new Map([["c", "Food"]]),
  groups: new Map<string, string>(),
  payees: new Map<string, string>(),
};

const text = (condition: typeof BLANK_CONDITION) => conditionText(condition, names, String);

describe("a report's conditions", () => {
  it("keep the operator a new field allows, and clear the value", () => {
    const some = withOp(BLANK_CONDITION, "oneOf");
    const account = withField(withValue(some, ["c"]), "account");
    assert.deepStrictEqual(account, { field: "account", op: "oneOf", value: [] });
    assert.deepStrictEqual(withField(account, "amount"), { field: "amount", op: "is", value: 0 });
    assert.strictEqual(text(withValue(BLANK_CONDITION, "c")), "Category is Food");
    assert.strictEqual(text(withOp(account, "onBudget")), "Account is on budget");
  });

  it("show the text looked for in a name, not a deleted id", () => {
    const found = { field: "payee", op: "contains", value: "Grocer" } as const;
    assert.strictEqual(text(found), "Payee contains Grocer");
  });

  it("get their own keys even when two are alike", () => {
    const keys = keyedConditions([BLANK_CONDITION, BLANK_CONDITION]).map(({ key }) => key);
    assert.lengthOf(new Set(keys), 2);
  });
});

describe("the sankey's columns", () => {
  const Layer = Schema.Literals([
    "payee",
    "income_category",
    "account",
    "budget",
    "category_group",
    "category",
  ]);

  it.prop(
    "always run left to right through columns the view has",
    [
      Schema.Literals(["spent", "budgeted"]),
      Schema.UndefinedOr(Layer),
      Schema.UndefinedOr(Layer),
      Schema.UndefinedOr(Schema.Literals(["from", "to"])),
    ],
    ([view, from, to, changed]) => {
      const layers = layersOf(view);
      const range = layerRange(view, { from, to }, changed);
      assert.include(layers, range.from);
      assert.isBelow(layers.indexOf(range.from), layers.indexOf(range.to));
      if (changed === "from" && from !== undefined && layers.indexOf(from) < layers.length - 1) {
        assert.strictEqual(range.from, layers.includes(from) ? from : range.from);
      }
    },
  );
});

describe("a report's figures", () => {
  it.prop(
    "age ticks reach past the oldest money and the target",
    [Schema.Array(Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 900 })))],
    ([ages]) => {
      const ticks = ageTicks(ages);
      assert.strictEqual(ticks[0], 0);
      assert.isAbove(ticks.at(-1) ?? 0, Math.max(TARGET_AGE, ...ages));
      assert.isAtMost(ticks.length, 13);
    },
  );

  it("a summary reads as money or as a percentage", () => {
    assert.strictEqual(summaryText(book, 123_456.4, false), "1,234.56");
    assert.strictEqual(summaryText(book, 12.3456, true), "12.35%");
  });

  it("only a percentage sends its divisor", () => {
    const divisor = { divisorConditions: [BLANK_CONDITION], divisorAllTimeDateRange: true };
    assert.notProperty(summaryInput({ content: { type: "sum", ...divisor } }), "divisorConditions");
    assert.deepInclude(summaryInput({ content: { type: "percentage", ...divisor } }), {
      divisorConditions: [BLANK_CONDITION],
      divisorConditionsOp: "and",
      divisorAllTimeDateRange: true,
    });
  });

  it("an assumption is read as it is written, and half-typed text changes nothing", () => {
    assert.strictEqual(writtenNumber(book, "percent", 0.0425), "4.25");
    assert.strictEqual(readNumber(book, "percent", "4.25"), 0.0425);
    assert.isNull(readNumber(book, "money", " "));
    assert.strictEqual(readNumber(book, "money", "1,200.50"), 120_050);
    assert.isUndefined(readNumber(book, "percent", "4x"));
  });

  it("the exported budget has a line a month, in whole units", () => {
    const intervals = [
      {
        date: "2026-01",
        budgeted: 50_000,
        spent: -41_005,
        overspendingAdjustment: 0,
        balance: 8995,
      },
    ];

    assert.strictEqual(
      budgetCsv({ intervals }),
      "Month,Budgeted,Spent,Overspending Adjustment,Balance\n2026-01,500.00,-410.05,0.00,89.95",
    );
    assert.strictEqual(csvFileName("Food & fun: 2026"), "Food  fun 2026.csv");
  });
});

describe("the saved reports", () => {
  const saved = [
    {
      id: "r2",
      name: "Rent",
      createdAt: 0,
      definition: {
        version: 1,
        type: "spending",
        settings: {},
        scope: { accounts: { mode: "all" } },
      },
    },
    { id: "r3", name: "Broken", createdAt: 0, availability: "unsupported" },
  ] as const;

  const EXPECTED = [
    { about: "Saved from Spending", label: "Rent", to: "/reports/spending?report=r2" },
  ];

  it("are listed by name, say what they were saved from, and leave out what cannot be opened", () => {
    assert.deepStrictEqual(
      savedEntries(saved).map(({ about, label, to }) => ({ about, label, to })),
      EXPECTED,
    );
  });
});

describe("saving a report", () => {
  it("names a copy apart from the report it copies, and keeps a widget's name", () => {
    const definition = {
      version: 1,
      type: "summary",
      settings: {},
      scope: { accounts: { mode: "all" } },
    } as const;
    const config = { version: 1, title: null, presentation: {} } as const;
    const held = { id: "r", name: "Summary", definition };
    const placed = ReportSource.Widget({
      ...held,
      config: { ...config, scope: { accounts: { mode: "inherit" } } },
      dashboard: { id: "p", name: "Today" },
    });
    assert.strictEqual(newReportName("Summary", null), "Summary");
    assert.strictEqual(newReportName("Summary", ReportSource.Report(held)), "Summary copy");
    assert.strictEqual(newReportName("Summary", placed), "Summary");
  });
});

describe("tags", () => {
  const tag: Tag = {
    id: "t",
    tag: "trip",
    color: null,
    description: "Holidays",
    hidden: false,
    count: 2,
  };

  it("are found by name or description", () => {
    assert.lengthOf(matchingTags([tag], " HOLI "), 1);
    assert.lengthOf(matchingTags([tag], "food"), 0);
  });

  it("send a name only when it changed, without its #", () => {
    const draft = tagDraftOf(tag);
    assert.notProperty(tagChange(tag, { ...draft, description: " " }), "tag");
    assert.deepInclude(tagChange(tag, { ...draft, description: " " }), { description: null });
    assert.deepInclude(tagChange(tag, { ...draft, name: " #travel " }), { tag: "travel" });
    assert.deepStrictEqual(newTag({ ...draft, name: "#new" }), {
      tag: "new",
      color: null,
      description: "Holidays",
    });
  });
});
