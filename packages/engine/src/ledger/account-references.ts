import { sql } from "drizzle-orm";
import type { Db } from "../db/open.ts";

const schedulesNaming = (db: Db, id: string): string[] =>
  db
    .all<{ name: string | null }>(
      sql`SELECT s.name FROM schedules s JOIN rules r ON r.id = s.rule_id
        WHERE instr(r.conditions, ${id}) OR instr(r.actions, ${id}) ORDER BY s.name`,
    )
    .map(({ name }) => (name === null ? "a schedule with no name" : `the schedule "${name}"`));

const rulesNaming = (db: Db, id: string): string[] => {
  const rules = db.all(
    sql`SELECT id FROM rules
      WHERE (instr(conditions, ${id}) OR instr(actions, ${id}))
        AND id NOT IN (SELECT rule_id FROM schedules)`,
  ).length;
  if (rules === 0) {
    return [];
  }
  return [rules === 1 ? "a rule" : `${rules} rules`];
};

const reportsNaming = (db: Db, id: string): string[] =>
  db
    .all<{ name: string }>(
      sql`SELECT name FROM custom_reports
        WHERE instr(definition, ${id}) OR instr(coalesce(legacy_definition, ''), ${id}) ORDER BY name`,
    )
    .map(({ name }) => `the saved report "${name}"`);

const dashboardsNaming = (db: Db, id: string): string[] =>
  db
    .all<{ name: string }>(
      sql`SELECT DISTINCT p.name FROM widgets w JOIN dashboard_pages p ON p.id = w.page_id
        WHERE instr(coalesce(w.config, ''), ${id}) OR instr(coalesce(w.definition, ''), ${id})
          OR instr(coalesce(w.meta, ''), ${id}) ORDER BY p.name`,
    )
    .map(({ name }) => `a widget on the dashboard "${name}"`);

export const namesOfAccount = (db: Db, id: string): string[] => [
  ...schedulesNaming(db, id),
  ...rulesNaming(db, id),
  ...reportsNaming(db, id),
  ...dashboardsNaming(db, id),
];
