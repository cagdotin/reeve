import { Schema } from "effect";
import type { SQLInputValue, StatementSync } from "node:sqlite";

export interface RowReader<Row> {
  readonly all: (statement: StatementSync, ...params: readonly SQLInputValue[]) => Row[];
  readonly get: (statement: StatementSync, ...params: readonly SQLInputValue[]) => Row | undefined;
  readonly one: (statement: StatementSync, ...params: readonly SQLInputValue[]) => Row;
}

export const byId = <Row extends { readonly id: string }>(rows: readonly Row[]) =>
  new Map(rows.map((row) => [row.id, row]));

export const rowReader = <Row>(row: Schema.ConstraintDecoder<Row>): RowReader<Row> => {
  const decode: (cause: unknown) => Row = Schema.decodeUnknownSync(row);
  return {
    all: (statement, ...params) => statement.all(...params).map((found) => decode(found)),
    get: (statement, ...params) => {
      const found = statement.get(...params);
      return found === undefined ? undefined : decode(found);
    },
    one: (statement, ...params) => decode(statement.get(...params)),
  };
};
