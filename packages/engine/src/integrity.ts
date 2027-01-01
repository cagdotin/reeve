import { Schema } from "effect";
import type { DatabaseSync } from "node:sqlite";
import { integrityProblems } from "./db/copy.ts";
import { quoteId } from "./db/open.ts";
import { rowReader } from "./db/rows.ts";

const Count = rowReader(Schema.Struct({ count: Schema.Finite }));

const Orphans = rowReader(
  Schema.Struct({ table: Schema.String, parent: Schema.String, count: Schema.Finite }),
);

const UNBALANCED = `
  SELECT count(*) AS count FROM (
    SELECT t.id FROM transactions t LEFT JOIN postings p ON p.transaction_id = t.id
    GROUP BY t.id HAVING count(p.id) < 2 OR sum(p.amount) != 0
  )`;

export const missingReferences = (
  client: DatabaseSync,
  among: (table: string) => boolean = () => true,
): string[] =>
  Orphans.all(
    client.prepare(
      `SELECT "table", parent, count(*) AS count FROM pragma_foreign_key_check GROUP BY 1, 2`,
    ),
  ).flatMap(({ table, parent, count }) =>
    among(table)
      ? [`Rows of ${quoteId(table)} that name a missing row of ${quoteId(parent)}: ${count}`]
      : [],
  );

const unbalancedTransactions = (client: DatabaseSync): string[] => {
  const { count } = Count.one(client.prepare(UNBALANCED));
  return count === 0
    ? []
    : [`Transactions whose postings are missing or do not sum to zero: ${count}`];
};

export const problemsOf = (client: DatabaseSync): string[] => {
  const damage = integrityProblems(client);
  return damage.length > 0
    ? damage
    : [...missingReferences(client), ...unbalancedTransactions(client)];
};
