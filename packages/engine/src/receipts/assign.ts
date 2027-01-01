import { normalizeText, wordOverlap } from "@reeve/contract/receipts";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { intToDay } from "@reeve/contract/rules";
import { invalid } from "../book.ts";
import type { Book } from "../book.ts";
import type { Db } from "../db/open.ts";
import {
  aliasMatch,
  aliasTexts,
  rejectedProducts,
  rememberProduct,
  upsertAlias,
} from "./aliases.ts";
import { loadContext, productRow } from "./context.ts";
import type { LineRow } from "./context.ts";
import { namedBy } from "./product-activity.ts";
import { lineRow } from "./receipts.ts";
import * as r from "./schema.ts";
import type { ProductAlias, ProductSuggestion } from "./types.ts";
import { lineView, receiptRow } from "./view.ts";
import { defined } from "../defined.ts";
import type { BookInput } from "../handler.ts";
import { changeRow } from "../db/change.ts";

const MIN_OVERLAP = 0.34;

export const suggestProducts = (
  db: Db,
  input: Omit<BookInput<"suggest_products">, "payeeId" | "code"> & {
    readonly payeeId?: string | null;
    readonly code?: string | null;
  },
): ProductSuggestion[] => {
  const payeeId = input.payeeId ?? null;
  const code = input.code ?? null;
  const limit = input.limit ?? 5;
  const products = new Map(
    db
      .select({ id: r.products.id, name: r.products.name })
      .from(r.products)
      .where(eq(r.products.archived, false))
      .all()
      .map((row) => [row.id, row.name]),
  );
  const rejected = rejectedProducts(db, payeeId, input.text, code);
  const best = new Map<string, ProductSuggestion>();
  const offer = (suggestion: ProductSuggestion) => {
    if (rejected.has(suggestion.productId) || !products.has(suggestion.productId)) {
      return;
    }
    const known = best.get(suggestion.productId);
    if (known === undefined || known.score < suggestion.score) {
      best.set(suggestion.productId, suggestion);
    }
  };
  const exact = aliasMatch(db, payeeId, input.text, code);
  if (exact !== null) {
    offer({
      productId: exact.productId,
      product: products.get(exact.productId) ?? "",
      score: 1,
      reason: exact.reason,
      matched: input.text,
    });
  }
  const key = normalizeText(input.text);
  for (const [id, name] of products) {
    const score = normalizeText(name) === key ? 0.95 : wordOverlap(input.text, name) * 0.9;
    if (score >= MIN_OVERLAP * 0.9) {
      offer({ productId: id, product: name, score: round(score), reason: "name", matched: name });
    }
  }

  for (const alias of aliasTexts(db)) {
    if (alias.rejected || (alias.payeeId !== null && alias.payeeId !== payeeId)) {
      continue;
    }
    const score = wordOverlap(input.text, alias.text) * 0.85;
    if (score >= MIN_OVERLAP * 0.85) {
      offer({
        productId: alias.productId,
        product: products.get(alias.productId) ?? "",
        score: round(score),
        reason: "alias-text",
        matched: alias.text,
      });
    }
  }
  return [...best.values()]
    .toSorted((a, b) => b.score - a.score || a.product.localeCompare(b.product))
    .slice(0, limit);
};

const round = (value: number) => Math.round(value * 1000) / 1000;

const assignedProduct = (
  db: Db,
  line: LineRow,
  { productId, notProductId, remember, applyToSimilar }: BookInput<"assign_line_product">,
) => {
  if (productId === undefined && notProductId === undefined) {
    const usesItsProduct = remember === true || applyToSimilar === true;
    return usesItsProduct && line.productId !== null
      ? line.productId
      : invalid("Give the line's product (productId), or one its text is not (notProductId)");
  }
  for (const id of [productId, notProductId]) {
    if (id !== undefined && id !== null) {
      productRow(db, id);
    }
  }
  if (notProductId !== undefined && productId === notProductId) {
    invalid("A line cannot get the product its text is not");
  }
  if (productId !== undefined) {
    return productId;
  }
  return line.productId === notProductId ? null : line.productId;
};

export const assignLineProduct = (book: Book, input: BookInput<"assign_line_product">) => {
  const { db } = book;
  const line = lineRow(db, input.line);
  const receipt = receiptRow(book, line.receiptId);
  const productId = assignedProduct(db, line, input);
  if (productId !== line.productId) {
    changeRow(db, r.receiptLines, line.id, { productId, appliedCategoryId: null });
  }
  const printed = { text: line.text, payeeId: receipt.payeeId, code: line.code };
  const aliases: ProductAlias[] = [];
  if (input.notProductId !== undefined) {
    aliases.push(upsertAlias(book, { ...printed, productId: input.notProductId, rejected: true }));
  }
  if (input.remember === true && productId !== null) {
    aliases.push(rememberProduct(book, { ...printed, productId, packSize: line.packSize }));
  }
  let updatedLines: string[] = [];
  if (input.applyToSimilar === true && productId !== null) {
    const key = normalizeText(line.text);
    updatedLines = db
      .select({ id: r.receiptLines.id, text: r.receiptLines.text })
      .from(r.receiptLines)
      .innerJoin(r.receipts, eq(r.receipts.id, r.receiptLines.receiptId))
      .where(
        and(
          isNull(r.receiptLines.productId),
          receipt.payeeId === null
            ? isNull(r.receipts.payeeId)
            : eq(r.receipts.payeeId, receipt.payeeId),
        ),
      )
      .all()
      .filter((each) => normalizeText(each.text) === key)
      .map((each) => each.id);

    if (updatedLines.length > 0) {
      db.update(r.receiptLines)
        .set({
          productId,
          packSize: sql`coalesce(${r.receiptLines.packSize}, ${line.packSize})`,
        })
        .where(inArray(r.receiptLines.id, updatedLines))
        .run();
    }
  }
  return { aliases, updatedLines };
};

interface UnassignedRow {
  readonly id: string;
  readonly text: string;
  readonly code: string | null;
  readonly date: number;
  readonly payee_id: string | null;
  readonly payee: string | null;
}

export const unassignedLines = (book: Book, input: BookInput<"list_unassigned_lines">) => {
  const where = input.payeeId === undefined ? sql`` : sql`AND r.payee_id = ${input.payeeId}`;
  const all = book.db.all<UnassignedRow>(
    sql`SELECT l.id, l.text, l.code, r.date, r.payee_id, p.name AS payee FROM receipt_lines l
       JOIN receipts r ON r.id = l.receipt_id LEFT JOIN payees p ON p.id = r.payee_id
       WHERE l.product_id IS NULL ${where}
       ORDER BY r.date DESC, r.created_at DESC, r.rowid DESC, l.position`,
  );
  const context = loadContext(book);
  const rows =
    input.named === true
      ? all.filter(namedBy(context, book.db.select().from(r.productAliases).all()))
      : all;
  const offset = input.offset ?? 0;
  const page = rows.slice(offset, offset + (input.limit ?? 100));
  const lines = new Map(
    (page.length === 0
      ? []
      : book.db
          .select()
          .from(r.receiptLines)
          .where(
            inArray(
              r.receiptLines.id,
              page.map((row) => row.id),
            ),
          )
          .all()
    ).map((line) => [line.id, line]),
  );

  return {
    total: rows.length,
    lines: page.map((row) => {
      const line = defined(lines.get(row.id));
      return {
        ...lineView(context, line),
        date: intToDay(row.date),
        payeeId: row.payee_id,
        payee: row.payee,
        suggestions: suggestProducts(book.db, {
          text: line.text,
          payeeId: row.payee_id,
          code: line.code,
          limit: 3,
        }),
      };
    }),
  };
};
