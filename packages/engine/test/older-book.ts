import { DatabaseSync } from "node:sqlite";
import { migrations } from "../src/db/migrations.gen.ts";

export const writeOlderBook = (file: string, applied: number, seed: string) => {
  const client = new DatabaseSync(file);
  for (const migration of migrations.slice(0, applied)) {
    for (const statement of migration.sql.split("--> statement-breakpoint")) {
      if (statement.trim() !== "") {
        client.exec(statement);
      }
    }
  }
  client.exec("CREATE TABLE __migrations (name TEXT PRIMARY KEY, applied_at INTEGER NOT NULL)");
  client.exec(seed);
  const insert = client.prepare("INSERT INTO __migrations (name, applied_at) VALUES (?, 0)");
  for (const migration of migrations.slice(0, applied)) {
    insert.run(migration.name);
  }
  client.close();
};
