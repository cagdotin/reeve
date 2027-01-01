import { normalizeText } from "@reeve/contract/receipts";
import { and, asc, eq, inArray, isNull, ne, or, sql } from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import { invalid, newId, notFound } from "../book.ts";
import type { Book } from "../book.ts";
import type { Db } from "../db/open.ts";
import * as t from "../db/schema.ts";
import { getPayee } from "../ledger/payees.ts";
import { blankToNull } from "../ledger/text.ts";
import { productRow } from "./context.ts";
import * as r from "./schema.ts";
import type { ProductAlias } from "./types.ts";
import { nowMillis } from "../clock.ts";
import type { BookInput } from "../handler.ts";
import { changeRow } from "../db/change.ts";

type AliasRow = typeof r.productAliases.$inferSelect;

const aliasRows = (db: Db, where?: SQL) =>
  db
    .select({ alias: r.productAliases, product: r.products.name, payee: t.payees.name })
    .from(r.productAliases)
    .innerJoin(r.products, eq(r.products.id, r.productAliases.productId))
    .leftJoin(t.payees, eq(t.payees.id, r.productAliases.payeeId))
    .where(where)
    .orderBy(
      asc(r.productAliases.key),
      asc(r.productAliases.createdAt),
      sql`${r.productAliases}.rowid`,
    )
    .all()
    .map(({ alias, product, payee }): ProductAlias => ({
      id: alias.id,
      productId: alias.productId,
      product,
      payeeId: alias.payeeId,
      payee,
      text: alias.text,
      key: alias.key,
      code: alias.code,
      packSize: alias.packSize,
      rejected: alias.rejected,
    }));

const getAlias = (db: Db, id: string): ProductAlias =>
  aliasRows(db, eq(r.productAliases.id, id))[0] ?? notFound("product alias", id);

export const listAliases = (book: Book, input: BookInput<"list_aliases">): ProductAlias[] =>
  aliasRows(
    book.db,
    and(
      input.productId === undefined ? undefined : eq(r.productAliases.productId, input.productId),
      input.payeeId === undefined
        ? undefined
        : or(eq(r.productAliases.payeeId, input.payeeId), isNull(r.productAliases.payeeId)),
      input.rejected === undefined ? undefined : eq(r.productAliases.rejected, input.rejected),
    ),
  );

const sameScope = (payeeId: string | null, key: string, code: string | null) =>
  and(
    payeeId === null ? isNull(r.productAliases.payeeId) : eq(r.productAliases.payeeId, payeeId),
    eq(r.productAliases.key, key),
    code === null ? isNull(r.productAliases.code) : eq(r.productAliases.code, code),
  );

const ofLine = (line: {
  readonly payeeId: string | null;
  readonly text: string;
  readonly code: string | null;
}) => sameScope(line.payeeId, normalizeText(line.text), blankToNull(line.code));

interface RememberedLine {
  readonly productId: string;
  readonly payeeId: string | null;
  readonly text: string;
  readonly code: string | null;
  readonly packSize: number | null;
}

export const rememberProduct = (book: Book, line: RememberedLine): ProductAlias => {
  book.db
    .delete(r.productAliases)
    .where(
      and(
        ofLine(line),
        ne(r.productAliases.productId, line.productId),
        eq(r.productAliases.rejected, false),
      ),
    )
    .run();
  const { packSize, ...alias } = line;
  return upsertAlias(book, {
    ...alias,
    ...(packSize !== null && { packSize }),
    rejected: false,
  });
};

export const rememberPackSize = (db: Db, line: RememberedLine): void => {
  db.update(r.productAliases)
    .set({ packSize: line.packSize })
    .where(
      and(
        ofLine(line),
        eq(r.productAliases.productId, line.productId),
        eq(r.productAliases.rejected, false),
      ),
    )
    .run();
};

export const upsertAlias = (
  book: Book,
  input: {
    readonly productId: string;
    readonly text: string;
    readonly payeeId?: string | null;
    readonly code?: string | null;
    readonly packSize?: number | null;
    readonly rejected: boolean;
  },
): ProductAlias => {
  const { db } = book;
  const key = normalizeText(input.text);
  if (key === "") {
    invalid("An alias needs text");
  }
  productRow(db, input.productId);
  const payeeId = input.payeeId ?? null;
  if (payeeId !== null) {
    getPayee(db, payeeId);
  }
  if (input.packSize !== undefined && input.packSize !== null && !(input.packSize > 0)) {
    invalid("A pack size is more than zero");
  }
  const code = blankToNull(input.code);
  const existing = db
    .select()
    .from(r.productAliases)
    .where(and(sameScope(payeeId, key, code), eq(r.productAliases.productId, input.productId)))
    .get();

  if (existing !== undefined) {
    changeRow(db, r.productAliases, existing.id, {
      rejected: input.rejected,
      text: input.text.trim(),
      packSize: input.packSize,
    });
    return getAlias(db, existing.id);
  }
  const id = newId();
  db.insert(r.productAliases)
    .values({
      id,
      productId: input.productId,
      payeeId,
      text: input.text.trim(),
      key,
      code,
      packSize: input.packSize ?? null,
      rejected: input.rejected,
      createdAt: nowMillis(),
    })
    .run();
  return getAlias(db, id);
};

export const deleteAlias = (book: Book, id: string) => {
  getAlias(book.db, id);
  book.db.delete(r.productAliases).where(eq(r.productAliases.id, id)).run();
  return { deleted: id };
};

export const rejectedProducts = (
  db: Db,
  payeeId: string | null,
  text: string,
  code: string | null,
): Set<string> => {
  const key = normalizeText(text);
  return new Set(
    db
      .select({ productId: r.productAliases.productId })
      .from(r.productAliases)
      .where(
        and(
          eq(r.productAliases.rejected, true),
          payeeId === null
            ? isNull(r.productAliases.payeeId)
            : or(eq(r.productAliases.payeeId, payeeId), isNull(r.productAliases.payeeId)),
          code === null
            ? eq(r.productAliases.key, key)
            : or(eq(r.productAliases.key, key), eq(r.productAliases.code, code)),
        ),
      )
      .all()
      .map((row) => row.productId),
  );
};

interface AliasMatch {
  readonly productId: string;
  readonly packSize: number | null;
  readonly reason: "store-alias" | "alias" | "code";
}

export const aliasMatch = (
  db: Db,
  payeeId: string | null,
  text: string,
  code: string | null,
): AliasMatch | null => {
  const key = normalizeText(text);
  const cleanCode = blankToNull(code);
  const candidates = db
    .select()
    .from(r.productAliases)
    .innerJoin(r.products, eq(r.products.id, r.productAliases.productId))
    .where(
      and(
        eq(r.productAliases.rejected, false),
        eq(r.products.archived, false),
        payeeId === null
          ? isNull(r.productAliases.payeeId)
          : or(eq(r.productAliases.payeeId, payeeId), isNull(r.productAliases.payeeId)),
        cleanCode === null
          ? eq(r.productAliases.key, key)
          : or(eq(r.productAliases.key, key), eq(r.productAliases.code, cleanCode)),
      ),
    )
    .all()
    .map((row) => row.product_aliases);
  const rejected = rejectedProducts(db, payeeId, text, cleanCode);
  const steps: readonly (readonly [AliasMatch["reason"], (alias: AliasRow) => boolean])[] = [
    ["code", (alias) => alias.payeeId !== null && cleanCode !== null && alias.code === cleanCode],
    ["store-alias", (alias) => alias.payeeId !== null && alias.key === key],
    ["code", (alias) => alias.payeeId === null && cleanCode !== null && alias.code === cleanCode],
    ["alias", (alias) => alias.payeeId === null && alias.key === key],
  ];

  for (const [reason, test] of steps) {
    const found = candidates.filter((alias) => test(alias) && !rejected.has(alias.productId));
    const products = new Set(found.map((alias) => alias.productId));
    if (products.size > 1) {
      return null;
    }
    const [first] = found;
    if (first !== undefined) {
      return { productId: first.productId, packSize: first.packSize, reason };
    }
  }
  return null;
};

export const moveAliases = (db: Db, from: readonly string[], to: string) => {
  const kept = new Set(
    db
      .select()
      .from(r.productAliases)
      .where(eq(r.productAliases.productId, to))
      .all()
      .map((alias) => `${alias.payeeId}|${alias.key}|${alias.code}`),
  );

  for (const alias of db
    .select()
    .from(r.productAliases)
    .where(inArray(r.productAliases.productId, [...from]))
    .all()) {
    const scope = `${alias.payeeId}|${alias.key}|${alias.code}`;
    if (kept.has(scope)) {
      db.delete(r.productAliases).where(eq(r.productAliases.id, alias.id)).run();
    } else {
      kept.add(scope);
      changeRow(db, r.productAliases, alias.id, { productId: to });
    }
  }
};

type PrintedItem = Pick<AliasRow, "key" | "code">;

const isLookedUpAlike = (a: PrintedItem, b: PrintedItem) =>
  a.key === b.key || (a.code !== null && a.code === b.code);

const isSettledBy = (known: readonly AliasRow[], alias: AliasRow) =>
  known.some((each) => {
    if (!isLookedUpAlike(each, alias)) {
      return false;
    }
    if (each.productId !== alias.productId) {
      return !each.rejected && !alias.rejected;
    }
    return each.rejected !== alias.rejected || (each.key === alias.key && each.code === alias.code);
  });

const storeAliases = (db: Db, payeeId: string): AliasRow[] =>
  db.select().from(r.productAliases).where(eq(r.productAliases.payeeId, payeeId)).all();

export const moveStoreAliases = (db: Db, from: readonly string[], to: string) => {
  for (const payeeId of from) {
    const known = storeAliases(db, to);
    for (const alias of storeAliases(db, payeeId)) {
      if (isSettledBy(known, alias)) {
        db.delete(r.productAliases).where(eq(r.productAliases.id, alias.id)).run();
      } else {
        changeRow(db, r.productAliases, alias.id, { payeeId: to });
      }
    }
  }
};

export const copyStoreAliases = (
  db: Db,
  { receipt, from, to }: { readonly receipt: string; readonly from: string; readonly to: string },
) => {
  const lines = db
    .select({ text: r.receiptLines.text, code: r.receiptLines.code })
    .from(r.receiptLines)
    .where(eq(r.receiptLines.receiptId, receipt))
    .all()
    .map(({ text, code }) => ({ key: normalizeText(text), code: blankToNull(code) }));
  const known = storeAliases(db, to);
  const copies = storeAliases(db, from).flatMap((alias) =>
    lines.some((line) => isLookedUpAlike(line, alias)) && !isSettledBy(known, alias)
      ? [{ ...alias, id: newId(), payeeId: to }]
      : [],
  );
  if (copies.length > 0) {
    db.insert(r.productAliases).values(copies).run();
  }
};

export const aliasTexts = (db: Db) =>
  db
    .select({
      productId: r.productAliases.productId,
      text: r.productAliases.text,
      payeeId: r.productAliases.payeeId,
      rejected: r.productAliases.rejected,
    })
    .from(r.productAliases)
    .all();
