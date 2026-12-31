// @effect-diagnostics nodeBuiltinImport:off -- These tests create temporary source fixtures and run the real oxlint binary against them.
import path from "node:path";

import { describe, expect, it } from "vitest";

import { migrationWritesPostings } from "../fence/postings-writes.ts";
import { fenceMessage } from "./fixtures/fence-message.ts";
import { lintFixtureTests } from "./oxlint-fixture-batch.ts";

const plugin = path.resolve(import.meta.dirname, "../fence/oxlint-plugin-ledger.ts");

const engine = "packages/engine/src";

const schema = 'import * as t from "../db/schema.ts";\n';

describe("one path writes postings", () => {
  const lintTest = lintFixtureTests({
    name: "ledger",
    plugin,
    fixtureFolder: "ledger-fixtures",
    rules: { "ledger/one-postings-path": "error" },
  });

  lintTest("refuses a write through the table, however it gets there", (fixture) => {
    for (const source of [
      "db.insert(t.postings).values(row).run();",
      "db.update(t.postings).set({ amount: 1 }).run();",
      "db.delete(t.postings).run();",
      "changeRow(db, t.postings, id, { amount: 1 });",
      'db.delete(t["postings"]).run();',
      "db.delete(t[name]).run();",
      "const table = t.postings;",
      "const { postings } = t;",
      "const tables = { ...t };",
      "for (const table of Object.values(t)) db.delete(table).run();",
      `db.run(sql\`DELETE FROM \${t.postings}\`);`,
      `db.run(sql\`UPDATE \${t.postings} SET amount = 1\`);`,
    ]) {
      fixture(engine, `${schema}${source}`).rejects("hands the `postings` table");
    }

    for (const source of [
      'import { postings } from "../db/schema.ts";',
      'import { postings as rows } from "./schema.ts";',
      'export { postings } from "./schema.ts";',
      'export * from "./db/schema.ts";',
    ]) {
      fixture(engine, source).rejects("hands the `postings` table");
    }
  });

  lintTest("refuses SQL that writes postings or a table it does not name", (fixture) => {
    for (const source of [
      'client.exec("DELETE FROM postings WHERE id = 1");',
      `client.prepare(\`UPDATE postings SET amount = \${amount}\`);`,
      "client.exec('insert or replace into \"postings\" values (1)');",
      "client.exec('INSERT INTO main.postings SELECT 1');",
      "db.run(sql`UPDATE postings SET amount = 1`);",
    ]) {
      fixture(engine, source).rejects("This SQL writes `postings`");
    }

    fixture("packages/server/src", 'client.exec("DELETE FROM postings");').rejects(
      "This SQL writes `postings`",
    );
    fixture(engine, `client.exec(\`DELETE FROM \${table}\`);`).rejects("a table it does not name");
    for (const source of [
      `client.exec(\`delete from \${table}\`);`,
      `client.exec(\`insert into \${table} values (1)\`);`,
      `client.exec(\`update \${table} set amount = 1\`);`,
      'client.exec("DELETE FROM " + table);',
      'client.exec("update " + table + " set amount = 1");',
      `client.exec(\`DELETE \` + "FROM " + table + " WHERE id = 1");`,
    ]) {
      fixture(engine, source).rejects("a table it does not name");
    }
    fixture(engine, 'client.exec("DELETE FROM " + "postings");').rejects(
      "This SQL writes `postings`",
    );
    fixture(engine, `client.exec(\`INSERT INTO main.\${table} VALUES (1)\`);`).rejects(
      "a table it does not name",
    );
  });

  lintTest("lets reads and other tables pass", (fixture) => {
    for (const source of [
      "type Row = typeof t.postings.$inferSelect;",
      "db.select({ id: t.postings.id }).from(t.postings).where(eq(t.postings.id, id)).get();",
      "query.innerJoin(t.postings, eq(t.postings.transactionId, t.transactions.id));",
      `db.all(sql\`SELECT 1 FROM \${t.postings} JOIN \${t.postings} ON \${t.postings.id} = 1\`);`,
      `query.orderBy(sql\`\${t.postings}.rowid\`);`,
      "db.update(t.accounts).set({ closed: true }).run();",
      `db.run(sql\`UPDATE \${t.accounts} SET closed = 1\`);`,
      "replacePostings(db, id, change.postings);",
      `invalid(\`this book has the update \${name}, which is newer\`);`,
      'client.prepare("SELECT 1 FROM " + table);',
      `client.prepare(\`SELECT sum(amount) FROM postings WHERE id = \${id}\`);`,
      `client.prepare(\`UPDATE rules SET rank = 1 WHERE id = \${id}\`);`,
    ]) {
      fixture(engine, `${schema}${source}`).passes();
    }

    fixture("packages/engine/test", 'client.exec("DELETE FROM postings");').passes();
  });

  it.each([
    "UPDATE `postings` SET `amount` = 0;",
    "INSERT INTO `__new_postings` SELECT * FROM `postings`;",
    "DROP TABLE `postings`;",
  ])("catches a migration with %s", (text) => {
    const [problem] = migrationWritesPostings({ file: "drizzle/new/migration.sql", text });

    expect(fenceMessage(problem ?? "")).toBeDefined();
  });

  it("lets a migration pass that only reads or extends postings", () => {
    const text =
      "ALTER TABLE `postings` ADD `x` text;\nUPDATE `payees` SET `x` = (SELECT 1 FROM `postings`);";

    expect(migrationWritesPostings({ file: "drizzle/new/migration.sql", text })).toStrictEqual([]);
  });
});
