import { eq } from "drizzle-orm";
import type { SQLiteColumn, SQLiteTable, SQLiteUpdateSetSource } from "drizzle-orm/sqlite-core";
import type { Db } from "./open.ts";

type RowTable = SQLiteTable & { readonly id: SQLiteColumn };

export const changeRow = <Table extends RowTable>(
  db: Db,
  table: Table,
  id: string,
  given: SQLiteUpdateSetSource<Table>,
) => {
  if (Object.values(given).some((value) => value !== undefined)) {
    db.update(table).set(given).where(eq(table.id, id)).run();
  }
};
