import { sql } from "drizzle-orm";
import type { SQL } from "drizzle-orm";

export const inList = (values: readonly (string | number)[]): SQL =>
  values.length === 0
    ? sql`NULL`
    : sql.join(
        values.map((value) => sql`${value}`),
        sql`, `,
      );
