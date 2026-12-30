import { Effect, FileSystem, Path } from "effect";
import { DatabaseSync } from "node:sqlite";
import * as fc from "fast-check";
import { afterAll, beforeAll, describe, expect, it } from "@effect/vitest";
import { runsOr, SEED } from "./budget.ts";
import { runSequence } from "./run.ts";
import { stepArbitrary } from "./steps.ts";
import { dumpDifference, dumpedRows, freezeOnlyDate, openWorld, thawClock } from "./world.ts";
import type { World } from "./world.ts";
import { checkProperty, platform, present } from "../helpers.ts";
import type { Output, RuleAction, RuleCondition } from "../helpers.ts";

const NEVER = 3_600_000;

const FORMATS = ["csv", "ofx", "qif", "camt", "rows"] as const;

type Format = (typeof FORMATS)[number];

const importSettings = { numRuns: runsOr(20), seed: SEED, includeErrorInReport: true };

const exportSettings = { numRuns: runsOr(12), seed: SEED, includeErrorInReport: true };

const restoreSettings = { numRuns: runsOr(3), seed: SEED, includeErrorInReport: true };

const row = fc.record({
  day: fc.integer({ min: 1, max: 28 }),
  amount: fc.oneof(
    { weight: 5, arbitrary: fc.constantFrom(-1000, 2500) },
    {
      weight: 1,
      arbitrary: fc.integer({ min: -500_000, max: 500_000 }).filter((each) => each !== 0),
    },
  ),
  payee: fc.constantFrom("REWE", "Aldi Süd", "Rent & Co", "Café, Bar"),
  notes: fc.option(fc.constantFrom("card 12", "lunch"), { nil: null }),
  id: fc.option(fc.constantFrom("a1", "a2", "a3", "a4", "a5", "a6"), { nil: null }),
});

type Row = typeof row extends fc.Arbitrary<infer A> ? A : never;

const dayOf = (each: Row) => `2026-06-${String(each.day).padStart(2, "0")}`;

const decimal = (cents: number) => (cents / 100).toFixed(2);

const quoted = (text: string) => `"${text.replaceAll('"', '""')}"`;

const escaped = (text: string) => text.replaceAll("&", "&amp;");

const FILES: Record<Exclude<Format, "rows">, (rows: readonly Row[]) => object> = {
  csv: (rows) => ({
    fileName: "bank.csv",
    content: [
      "Date,Payee,Notes,Amount",
      ...rows.map((each) =>
        [dayOf(each), quoted(each.payee), quoted(each.notes ?? ""), decimal(each.amount)].join(","),
      ),
    ].join("\n"),
  }),
  ofx: (rows) => ({
    fileName: "bank.ofx",
    content: `<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKTRANLIST>${rows
      .map(
        (each) =>
          `<STMTTRN><TRNTYPE>OTHER</TRNTYPE><DTPOSTED>${dayOf(each).replaceAll("-", "")}</DTPOSTED><TRNAMT>${decimal(each.amount)}</TRNAMT>${
            each.id === null ? "" : `<FITID>${each.id}</FITID>`
          }<NAME>${escaped(each.payee)}</NAME>${each.notes === null ? "" : `<MEMO>${each.notes}</MEMO>`}</STMTTRN>`,
      )
      .join("")}</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`,
  }),
  qif: (rows) => ({
    fileName: "bank.qif",
    dateFormat: "yyyy mm dd",
    content: [
      "!Type:Bank",
      ...rows.flatMap((each) => [
        `D${dayOf(each)}`,
        `T${decimal(each.amount)}`,
        `P${each.payee}`,
        ...(each.notes === null ? [] : [`M${each.notes}`]),
        "^",
      ]),
      "",
    ].join("\n"),
  }),
  camt: (rows) => ({
    fileName: "bank.xml",
    content: `<?xml version="1.0"?><Document><BkToCstmrStmt><Stmt>${rows
      .map(
        (each) =>
          `<Ntry><Amt Ccy="EUR">${decimal(Math.abs(each.amount))}</Amt><CdtDbtInd>${
            each.amount < 0 ? "DBIT" : "CRDT"
          }</CdtDbtInd><ValDt><Dt>${dayOf(each)}</Dt></ValDt>${
            each.id === null ? "" : `<AcctSvcrRef>${each.id}</AcctSvcrRef>`
          }<AddtlNtryInf>${escaped(each.payee)}</AddtlNtryInf></Ntry>`,
      )
      .join("")}</Stmt></BkToCstmrStmt></Document>`,
  }),
};

const bankRow = (each: Row) => {
  const plain = { date: dayOf(each), amount: each.amount, payee: each.payee };
  const noted = each.notes === null ? plain : { ...plain, notes: each.notes };

  return each.id === null ? noted : { ...noted, importedId: each.id };
};

const importInput = (format: Format, rows: readonly Row[]) =>
  format === "rows"
    ? {
        rows: rows.map(bankRow),
      }
    : FILES[format](rows);

const ruleDraw = fc.constantFrom("none", "rename", "category", "notes", "delete", "move");

const addRule = Effect.fnUntraced(function* addRule(
  world: World,
  kind: string,
  categories: readonly string[],
  other: string,
) {
  const conditions: RuleCondition[] = [{ op: "contains", field: "imported_payee", value: "e" }];
  const payee = kind === "rename" ? (yield* world.call("create_payee", { name: "Shop" })).id : null;

  const actions = new Map<string, RuleAction[]>([
    ["rename", [{ op: "set", field: "payee", value: payee }]],
    ["category", [{ op: "set", field: "category", value: categories[0] }]],
    ["notes", [{ op: "append-notes", value: " ruled" }]],
    ["delete", [{ op: "delete-transaction" }]],
    ["move", [{ op: "set", field: "account", value: other }]],
  ]).get(kind);

  if (actions !== undefined) {
    yield* world.call("create_rule", { conditions, actions, recategorize: false });
  }
});

const balanceOf = Effect.fnUntraced(function* balanceOf(
  world: World,
  ...accounts: readonly string[]
) {
  const { rows } = yield* world.call("list_transactions", {});

  return rows
    .filter((each) => accounts.includes(each.accountId))
    .reduce((total, each) => total + each.amount, 0);
});

const withCategories = Effect.fnUntraced(function* withCategories(world: World) {
  return (yield* world.call("list_categories")).flatMap((group) =>
    group.categories.map((each) => each.id),
  );
});

beforeAll(freezeOnlyDate);

afterAll(thawClock);

const secondImportChangesNothing = Effect.fnUntraced(function* secondImportChangesNothing(
  format: Format,
  rows: readonly Row[],
  already: readonly (readonly [Row, boolean])[],
  rule: string,
) {
  const world = yield* openWorld;

  const account = (yield* world.call("create_account", { name: "Checking" })).id;
  const other = (yield* world.call("create_account", { name: "Card" })).id;

  for (const [each, named] of already) {
    const unnamed = { date: dayOf(each), account, amount: each.amount };

    yield* world.call("create_transaction", named ? { ...unnamed, payee: each.payee } : unnamed);
  }

  yield* addRule(world, rule, yield* withCategories(world), other);
  const input = { account, ...importInput(format, rows) };
  const before = yield* balanceOf(world, account, other);
  const first = yield* world.call("import_transactions", input);

  const added = first.added.map(
    Effect.fnUntraced(function* added(id: string) {
      const tx = yield* world.call("get_transaction", { id });

      return present(tx.postings.find((each) => [account, other].includes(each.accountId))).amount;
    }),
  );

  const taken = (yield* Effect.all(added, { concurrency: "unbounded" })).reduce(
    (total, each) => total + each,
    0,
  );

  expect(yield* balanceOf(world, account, other), "the first import's money").toBe(before + taken);
  const dump = world.dump();
  const second = yield* world.call("import_transactions", input);
  expect(second.added, "the second import adds").toEqual([]);
  const ids = rows.flatMap((each) => (each.id === null ? [] : [each.id]));

  if (new Set(ids).size < ids.length) {
    return;
  }

  expect(
    second.updated,
    "A bank's id names one transaction: when a file reuses one, its rows merge by it. the second import updates",
  ).toEqual([]);
  expect(dumpDifference(dump, world.dump()), "the second import").toBeNull();
});

const competing = (payee: Row["payee"]) =>
  row.map((each) => ({ ...each, day: (each.day % 10) + 1, amount: 2500, payee, id: null }));

describe("importing a bank file", () => {
  it.effect(
    "a second import of the same file adds nothing and changes nothing",
    () =>
      checkProperty(
        [
          fc.constantFrom(...FORMATS),
          fc.array(row, { minLength: 1, maxLength: 12 }),
          fc.array(fc.tuple(row, fc.boolean()), { maxLength: 4 }),
          ruleDraw,
        ],
        secondImportChangesNothing,
        importSettings,
      ),
    {
      // oxlint-disable-next-line landmines/no-flake-masking-timeout -- REEVE_PROPERTY_RUNS scales this property far past the default budget (pnpm test:properties, the benchmark)
      timeout: NEVER,
    },
  );

  it.effect(
    "so does one whose rows compete for the same transactions",
    () =>
      checkProperty(
        [
          fc.constantFrom<Format>("csv", "qif"),
          fc.array(competing("REWE"), { minLength: 2, maxLength: 8 }),
          fc.array(fc.tuple(competing("Aldi Süd"), fc.boolean()), { minLength: 1, maxLength: 3 }),
        ],
        (format, rows, already) => secondImportChangesNothing(format, rows, already, "none"),
        importSettings,
      ),
    {
      // oxlint-disable-next-line landmines/no-flake-masking-timeout -- REEVE_PROPERTY_RUNS scales this property far past the default budget (pnpm test:properties, the benchmark)
      timeout: NEVER,
    },
  );
});

const money = fc.integer({ min: -100_000_000, max: 100_000_000 });

const exported = fc.record({
  day: fc.integer({ min: 1, max: 28 }),
  amount: money,
  kind: fc.constantFrom("uncategorized", "category", "transfer", "split"),
  payee: fc.option(fc.constantFrom("Rewe", "=SUM(A1)", "-minus", "Aldi, Süd"), { nil: null }),
  notes: fc.option(fc.constantFrom("lunch", "+1 more", 'say "hi"'), { nil: null }),
  cleared: fc.boolean(),
});

type Exported = typeof exported extends fc.Arbitrary<infer A> ? A : never;

const addExported = Effect.fnUntraced(function* addExported(
  world: World,
  account: string,
  other: string,
  categories: readonly string[],
  each: Exported,
) {
  const third = Math.trunc(each.amount / 3);

  const lines = {
    uncategorized: {},
    category: { category: present(categories[2]) },
    transfer: { transferAccount: other },
    split: {
      splits: [
        { amount: third, category: present(categories[0]) },
        { amount: each.amount - third, category: present(categories[1]), memo: "rest" },
      ],
    },
  }[each.kind];

  yield* world.call("create_transaction", {
    date: `2026-06-${String(each.day).padStart(2, "0")}`,
    account,
    amount: each.amount,
    payee: each.payee,
    notes: each.notes,
    cleared: each.cleared,
    ...lines,
  });
});

const daily = (rows: Output<"list_transactions">["rows"]) => {
  const days = new Map<string, number>();

  for (const each of rows) {
    days.set(each.date, (days.get(each.date) ?? 0) + each.amount);
  }

  return new Map(
    [...days].filter(([, total]) => total !== 0).toSorted(([a], [b]) => a.localeCompare(b)),
  );
};

describe("exporting and importing back", () => {
  it.effect(
    "an account's CSV imported into an empty account gives the same money on the same days",
    () =>
      checkProperty(
        [fc.array(exported, { maxLength: 10 })],
        (drawn) =>
          Effect.gen(function* anAccountSCsvImportedInto() {
            const world = yield* openWorld;
            const account = (yield* world.call("create_account", { name: "Checking" })).id;
            const other = (yield* world.call("create_account", { name: "Savings" })).id;
            const copy = (yield* world.call("create_account", { name: "Copy" })).id;
            const categories = yield* withCategories(world);

            for (const each of drawn) {
              yield* addExported(world, account, other, categories, each);
            }

            const content = yield* world.call("export_transactions", { account });

            if (drawn.length > 0) {
              yield* world.call("import_transactions", {
                account: copy,
                content,
                fileName: "export.csv",
              });
            }

            const read = Effect.fnUntraced(function* read(id: string) {
              return (yield* world.call("list_transactions", { account: id })).rows;
            });

            expect(daily(yield* read(copy))).toEqual(daily(yield* read(account)));
          }),
        exportSettings,
      ),
    {
      // oxlint-disable-next-line landmines/no-flake-masking-timeout -- REEVE_PROPERTY_RUNS scales this property far past the default budget (pnpm test:properties, the benchmark)
      timeout: NEVER,
    },
  );

  it.effect(
    "imported back into its own account, a CSV without splits adds nothing",
    () =>
      checkProperty(
        [fc.array(exported, { minLength: 1, maxLength: 10 })],
        (drawn) =>
          Effect.gen(function* importedBackIntoItsOwnAccount() {
            const world = yield* openWorld;
            const account = (yield* world.call("create_account", { name: "Checking" })).id;
            const other = (yield* world.call("create_account", { name: "Savings" })).id;
            const categories = yield* withCategories(world);

            for (const each of drawn) {
              if (each.kind !== "split") {
                yield* addExported(world, account, other, categories, each);
              }
            }

            const { rows } = yield* world.call("list_transactions", { account });

            if (rows.length === 0) {
              return;
            }

            const content = yield* world.call("export_transactions", { account });

            const result = yield* world.call("import_transactions", {
              account,
              content,
              fileName: "export.csv",
            });

            expect(result.added).toEqual([]);
          }),
        exportSettings,
      ),
    {
      // oxlint-disable-next-line landmines/no-flake-masking-timeout -- REEVE_PROPERTY_RUNS scales this property far past the default budget (pnpm test:properties, the benchmark)
      timeout: NEVER,
    },
  );

  it.effect(
    "a book's backup restores every row and reads the same through operations",
    () =>
      checkProperty(
        [fc.array(stepArbitrary, { maxLength: 25, size: "max" })],
        (drawn) =>
          Effect.gen(function* aBookSBackupRestoresEvery() {
            const files = yield* FileSystem.FileSystem;
            const path = yield* Path.Path;
            const folder = yield* files.makeTempDirectoryScoped({ prefix: "reeve-backup-" });

            yield* runSequence(drawn, new Map(), (world) =>
              Effect.gen(function* restoresWhatItBacksUp() {
                const backup = path.join(folder, "backup.sqlite");
                yield* world.call("export_book", { path: backup });

                const restored = yield* world.call("restore_book", {
                  path: backup,
                  name: "Restored",
                });

                const book = restored.id;
                const copy = new DatabaseSync(restored.file, { readOnly: true });

                const rows = (table: string) =>
                  JSON.stringify(copy.prepare(`SELECT * FROM "${table}" ORDER BY rowid`).all());

                const original = world.dump();

                for (const table of Object.keys(original)) {
                  if (table === "__migrations") {
                    continue;
                  }

                  const source = dumpedRows(present(original[table])).map(
                    ({ _rowid, ...each }) => each,
                  );

                  if (table === "book_settings" || table === "settings") {
                    continue;
                  }

                  expect([table, rows(table)]).toEqual([table, JSON.stringify(source)]);
                }

                copy.close();

                for (const [op, input] of [
                  ["list_accounts", {}],
                  ["list_categories", {}],
                  ["list_rules", {}],
                  ["list_payees", {}],
                  ["list_schedules", {}],
                  ["get_budget", { month: "2026-06" }],
                ] as const) {
                  expect([op, yield* world.call(op, { ...input, book })]).toEqual([
                    op,
                    yield* world.call(op, input),
                  ]);
                }

                expect((yield* world.call("undo", { book })).done, "no undo history").toBe(false);
              }),
            );
          }).pipe(Effect.provide(platform)),
        restoreSettings,
      ),
    {
      // oxlint-disable-next-line landmines/no-flake-masking-timeout -- REEVE_PROPERTY_RUNS scales this property far past the default budget (pnpm test:properties, the benchmark)
      timeout: NEVER,
    },
  );
});
