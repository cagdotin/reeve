import openSqlite from "@sqlite.org/sqlite-wasm";
import type { PreparedStatement, SqlValue } from "@sqlite.org/sqlite-wasm";
import { Predicate } from "effect";

const KEPT_STATEMENTS = 300;

const { capi, oo1, wasm } = await openSqlite();

const book = new oo1.DB(":memory:");

type Named = Readonly<Record<string, SqlValue>>;

type Param = SqlValue | Named;

const isNamed = (param: Param | undefined): param is Named =>
  Predicate.isObject(param) && !ArrayBuffer.isView(param) && !(param instanceof ArrayBuffer);

const bind = (statement: PreparedStatement, params: readonly Param[]) => {
  const [first] = params;
  if (isNamed(first)) {
    statement.bind(first);
  } else if (params.length > 0) {
    statement.bind(params.flatMap((param) => (isNamed(param) ? [] : [param])));
  }
};

const readBook = (bytes: Uint8Array) => {
  const copy = wasm.allocFromTypedArray(bytes);
  book.checkRc(
    capi.sqlite3_deserialize(
      book,
      "main",
      copy,
      bytes.byteLength,
      bytes.byteLength,
      // oxlint-disable-next-line no-bitwise -- SQLite takes its flags as one number.
      capi.SQLITE_DESERIALIZE_FREEONCLOSE | capi.SQLITE_DESERIALIZE_RESIZEABLE,
    ),
  );
};

export const bookInThePage = {
  read: readBook,
  bytes: () => capi.sqlite3_js_db_export(book),
};

const keepStatements = () => {
  const kept = new Map<string, PreparedStatement>();
  const letGo = (most: number) => {
    for (const [sql, statement] of kept) {
      if (kept.size <= most) {
        return;
      }
      statement.finalize();
      kept.delete(sql);
    }
  };
  return {
    of: (sql: string) => {
      const statement = kept.get(sql) ?? book.prepare(sql);
      kept.delete(sql);
      kept.set(sql, statement);
      letGo(KEPT_STATEMENTS);
      return statement;
    },
    close: () => {
      letGo(0);
    },
  };
};

const statementOf = (statements: ReturnType<typeof keepStatements>, sql: string) => {
  let asArrays = false;
  const rowsOf = (params: readonly Param[], most: number) => {
    const statement = statements.of(sql);
    const rows: (SqlValue[] | Record<string, SqlValue>)[] = [];
    try {
      bind(statement, params);
      while (rows.length < most && statement.step()) {
        rows.push(asArrays ? statement.get([]) : statement.get({}));
      }
    } finally {
      statement.reset(true);
    }
    return rows;
  };
  statements.of(sql);
  return {
    setReturnArrays: (on: boolean) => {
      asArrays = on;
    },
    all: (...params: readonly Param[]) => rowsOf(params, Number.POSITIVE_INFINITY),
    get: (...params: readonly Param[]) => rowsOf(params, 1)[0],
    run: (...params: readonly Param[]) => {
      rowsOf(params, Number.POSITIVE_INFINITY);
      return {
        changes: book.changes(),
        lastInsertRowid: Number(capi.sqlite3_last_insert_rowid(book)),
      };
    },
  };
};

export class DatabaseSync {
  readonly #book = book;
  readonly #statements = keepStatements();

  get isTransaction() {
    return capi.sqlite3_get_autocommit(this.#book) === 0;
  }

  exec(sql: string) {
    this.#book.exec(sql);
  }

  prepare(sql: string) {
    return statementOf(this.#statements, sql);
  }

  function(
    name: string,
    options: { readonly deterministic?: boolean },
    run: (...values: SqlValue[]) => SqlValue,
  ) {
    this.#book.createFunction(name, (_context, ...values) => run(...values), {
      arity: run.length,
      deterministic: options.deterministic === true,
    });
  }

  close() {
    this.#statements.close();
  }
}
