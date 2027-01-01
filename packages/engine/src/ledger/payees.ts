import type { Payee } from "@reeve/contract";
import { asc, eq, inArray, ne, sql } from "drizzle-orm";
import { invalid, newId, notFound } from "../book.ts";
import type { Book } from "../book.ts";
import type { Db } from "../db/open.ts";
import { defined } from "../defined.ts";
import * as t from "../db/schema.ts";
import { dropFromRules, moveInRules, namedInRule } from "./rule-references.ts";
import { blankToNull, foldedName, givenText } from "./text.ts";
import type { BookInput } from "../handler.ts";
import { changeRow } from "../db/change.ts";

const payeeRows = (db: Db, where?: ReturnType<typeof eq>) =>
  db
    .select({
      id: t.payees.id,
      name: t.payees.name,
      description: t.payees.description,
      favorite: t.payees.favorite,
      learnCategories: t.payees.learnCategories,
      transactionCount: sql<number>`(SELECT count(*) FROM ${t.transactions} WHERE ${t.transactions.payeeId} = ${t.payees.id})`,
    })
    .from(t.payees)
    .where(where)
    .orderBy(asc(sql`lower(${t.payees.name})`))
    .all();

export const listPayees = (book: Book): Payee[] => payeeRows(book.db);

export const getPayee = (db: Db, id: string): Payee =>
  payeeRows(db, eq(t.payees.id, id))[0] ?? notFound("payee", id);

const foldedMatch = (db: Db, name: string, except?: string) => {
  const wanted = foldedName(name);
  return db
    .select({ id: t.payees.id, name: t.payees.name })
    .from(t.payees)
    .where(except === undefined ? undefined : ne(t.payees.id, except))
    .orderBy(sql`rowid`)
    .all()
    .find((each) => foldedName(each.name) === wanted);
};

export const payeeNamed = (db: Db, name: string | null | undefined): string | null => {
  const wanted = blankToNull(name);
  if (wanted === null) {
    return null;
  }
  const exact = db
    .select({ id: t.payees.id })
    .from(t.payees)
    .where(eq(t.payees.name, wanted))
    .get();
  return exact?.id ?? foldedMatch(db, wanted)?.id ?? null;
};

export const payeeIdFor = (db: Db, name: string | null | undefined): string | null => {
  const wanted = blankToNull(name);
  const found = payeeNamed(db, wanted);
  if (wanted === null || found !== null) {
    return found;
  }
  const id = newId();
  db.insert(t.payees).values({ id, name: wanted }).run();
  return id;
};

export const createPayee = (book: Book, input: BookInput<"create_payee">): Payee => {
  const id = payeeIdFor(book.db, input.name) ?? invalid("A payee needs a name");
  changeRow(book.db, t.payees, id, { description: givenText(input.description) });
  return getPayee(book.db, id);
};

const refuseTakenName = (db: Db, id: string, name: string) => {
  if (getPayee(db, id).name === name) {
    return;
  }
  const taken = foldedMatch(db, name, id);
  if (taken !== undefined) {
    invalid(`There is already a payee named ${taken.name}: merge them`);
  }
};

export const updatePayee = (book: Book, input: BookInput<"update_payee">): Payee => {
  getPayee(book.db, input.id);
  const name = input.name?.trim();
  if (name !== undefined) {
    if (name === "") {
      invalid("A payee needs a name");
    }
    refuseTakenName(book.db, input.id, name);
  }
  changeRow(book.db, t.payees, input.id, {
    name,
    description: givenText(input.description),
    favorite: input.favorite,
    learnCategories: input.learnCategories,
  });
  return getPayee(book.db, input.id);
};

export const payeesNamedBy = (rule: typeof t.rules.$inferSelect): ReadonlySet<string> =>
  namedInRule(rule, "payee");

export const isPayeeUsed = (db: Db, id: string): boolean => {
  const { description, favorite, learnCategories, transactionCount } = getPayee(db, id);
  if (transactionCount > 0 || favorite || !learnCategories || blankToNull(description) !== null) {
    return true;
  }
  const { named } = defined(
    db.get<{ named: number }>(
      sql`SELECT EXISTS (SELECT 1 FROM payees_apart WHERE ${id} IN (payee_id, other_id))
         OR EXISTS (SELECT 1 FROM rules WHERE instr(conditions, ${id}) OR instr(actions, ${id}))
         OR EXISTS (SELECT 1 FROM widgets
           WHERE instr(meta, ${id}) OR instr(config, ${id}) OR instr(definition, ${id}))
         OR EXISTS (SELECT 1 FROM custom_reports
           WHERE instr(definition, ${id}) OR instr(legacy_definition, ${id})) AS named`,
    ),
  );
  return named === 1;
};

export const mergePayees = (book: Book, input: BookInput<"merge_payees">): Payee => {
  const target = getPayee(book.db, input.target);
  const others = input.merge.filter((id) => id !== input.target);
  if (others.length === 0) {
    return target;
  }
  const merged = others.map((id) => getPayee(book.db, id));
  book.db
    .update(t.transactions)
    .set({ payeeId: input.target })
    .where(inArray(t.transactions.payeeId, others))
    .run();
  moveInRules(book.db, "payee", new Set(others), input.target);
  const description = merged.find(
    (each) => each.description !== null && each.description !== "",
  )?.description;
  if (target.description === null && description !== undefined) {
    changeRow(book.db, t.payees, input.target, { description });
  }
  book.db.delete(t.payees).where(inArray(t.payees.id, others)).run();
  return getPayee(book.db, input.target);
};

const refuseScheduled = (db: Db, ids: ReadonlySet<string>) => {
  const rows = db
    .select({ rule: t.rules, schedule: t.schedules.name })
    .from(t.schedules)
    .innerJoin(t.rules, eq(t.rules.id, t.schedules.ruleId))
    .all();

  for (const { rule, schedule } of rows) {
    const named = [...payeesNamedBy(rule)].find((id) => ids.has(id));
    if (named !== undefined) {
      invalid(
        `${getPayee(db, named).name} is used by ${schedule === null ? "a schedule" : `the schedule ${schedule}`}: change the schedule first`,
      );
    }
  }
};

export const deletePayees = (book: Book, ids: readonly string[]) => {
  for (const id of ids) {
    getPayee(book.db, id);
  }
  const gone = new Set(ids);
  refuseScheduled(book.db, gone);
  book.db
    .update(t.transactions)
    .set({ payeeId: null })
    .where(inArray(t.transactions.payeeId, [...ids]))
    .run();
  dropFromRules(book.db, "payee", gone);
  book.db
    .delete(t.payees)
    .where(inArray(t.payees.id, [...ids]))
    .run();
  return { deleted: [...ids] };
};
